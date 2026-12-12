import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import { getOrderById, updateOrderStatus, updatePaymentStatus, updateTrackingInfo, cancelOrder, approveReturn, rejectReturn } from '@/lib/models/order';
import { getPaymentByOrderId } from '@/lib/models/payment';
import { sendEmail } from '@/lib/email';
import { generateOrderStatusUpdateEmailHTML, generatePaymentStatusUpdateEmailHTML, generateCancelReturnStatusEmailHTML } from '@/lib/email-templates';
import { ObjectId } from 'mongodb';
import { getUserFromRequest, isVendor, isAdmin } from '@/lib/auth';
import { isShiprocketEnabled } from '@/lib/shiprocket-env';
import { getDefaultPickupAddress, resolveVendorPickupAddress } from '@/lib/vendor-pickup';
import { getVendorById } from '@/lib/models/vendor';
import { isCodPayment } from '@/lib/cod-charge';

async function resolveOrderPrimaryDispatch(order: {
  items?: Array<{ vendorId?: string | { toString(): string } }>;
}) {
  const vendorId = order.items
    ?.map(item => (item.vendorId ? String(item.vendorId) : ''))
    .find(Boolean);
  if (!vendorId) return null;

  try {
    const vendor = await getVendorById(vendorId);
    const primary = getDefaultPickupAddress(vendor as any);
    if (!primary) return null;
    return {
      vendorId,
      label: primary.label,
      address1: primary.address1,
      address2: primary.address2 || '',
      city: primary.city,
      state: primary.state,
      pinCode: primary.pinCode,
      country: primary.country || 'India',
      phone: primary.phone || '',
      isPrimary: true,
      shiprocketVerified: !!primary.shiprocketVerified,
      shiprocketPickupCode: primary.shiprocketPickupCode || '',
      shiprocketSyncedAt: primary.shiprocketSyncedAt || '',
      shiprocketSyncError: primary.shiprocketSyncError || '',
    };
  } catch (error) {
    console.warn('[Order GET] Could not resolve primary dispatch address:', error);
    return null;
  }
}

interface ShiprocketSyncPayload {
  attempted: boolean;
  enabled: boolean;
  success: boolean;
  error?: string;
  warning?: string;
  shipmentId?: number;
  shiprocketOrderId?: number;
  awbCode?: string;
  courierName?: string;
  pickupSource?: string;
  pickupLocationUsed?: string;
  pickupLocationRequested?: string;
  cancelledInShiprocket?: boolean;
  cancelledAt?: Date;
}

async function saveShiprocketSync(orderId: string, sync: ShiprocketSyncPayload) {
  try {
    const { db } = await connectToDatabase();
    await db.collection('orders').updateOne(
      { _id: new ObjectId(orderId) },
      { $set: { shiprocketSync: { ...sync, at: new Date() }, updatedAt: new Date() } }
    );
  } catch (error) {
    console.error('[Ready for Pickup] Failed to save shiprocketSync on order:', error);
  }
}

function readyForPickupFailedResponse(
  currentOrder: Record<string, unknown>,
  error: string,
  shiprocket: ShiprocketSyncPayload
) {
  return NextResponse.json(
    {
      success: false,
      error,
      shiprocket,
      order: {
        ...currentOrder,
        _id: (currentOrder as { _id?: { toString(): string } })._id?.toString(),
      },
    },
    { status: 422 }
  );
}

function normalizeId(value: any): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && typeof value.toString === 'function') return value.toString();
  return undefined;
}

// GET - Get order details
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const currentUser = getUserFromRequest(request);
    
    // Check authentication
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const order = await getOrderById(id);

    if (!order) {
      return NextResponse.json(
        { error: 'Order not found' },
        { status: 404 }
      );
    }

    // Check authorization
    // Vendors can only view orders containing their products
    if (isVendor(currentUser)) {
      const hasVendorItem = order.items?.some((item: any) => 
        item.vendorId && item.vendorId.toString() === currentUser.id
      );
      
      if (!hasVendorItem) {
        return NextResponse.json(
          { error: 'Access denied. You can only view orders containing your products.' },
          { status: 403 }
        );
      }
    } else if (!isAdmin(currentUser)) {
      // Not admin or vendor
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 403 }
      );
    }
    // Admins can view all orders

    const primaryDispatch = await resolveOrderPrimaryDispatch(order);

    return NextResponse.json({
      success: true,
      order: {
        ...order,
        _id: order._id?.toString(),
        primaryDispatch,
      },
    });
  } catch (error: any) {
    console.error('[Admin Order API] Error fetching order:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch order' },
      { status: 500 }
    );
  }
}

// PUT - Update order
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const currentUser = getUserFromRequest(request);
    
    // Check authentication
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }
    
    // Only allow admins and vendors
    if (!isAdmin(currentUser) && !isVendor(currentUser)) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { 
      orderStatus, 
      paymentStatus, 
      tracking, 
      adminNotes,
      refundAmount,
      refundReason,
      action, // 'approve_return', 'reject_return'
      rejectionReason,
    } = body;

    let shiprocketSync: ShiprocketSyncPayload | undefined;

    // Get current order before updates
    const currentOrder = await getOrderById(id);
    if (!currentOrder) {
      return NextResponse.json(
        { error: 'Order not found' },
        { status: 404 }
      );
    }

    // Check authorization - vendors can only update orders containing their products
    if (isVendor(currentUser)) {
      const hasVendorItem = currentOrder.items?.some((item: any) => 
        item.vendorId && item.vendorId.toString() === currentUser.id
      );
      
      if (!hasVendorItem) {
        return NextResponse.json(
          { error: 'Access denied. You can only update orders containing your products.' },
          { status: 403 }
        );
      }
      // Vendors can do everything for their orders (status, payment, tracking, cancel, returns, etc.)
    }

    // Handle approval/rejection actions (only for returns now, cancellations are direct)
    if (action === 'approve_return') {
      const approvedOrder = await approveReturn(id, adminNotes);
      
      // Send email notification
      try {
        if (approvedOrder) {
          const emailHTML = generateCancelReturnStatusEmailHTML({
            customerName: approvedOrder.customerName,
            orderNumber: approvedOrder.orderNumber,
            type: 'return',
            status: 'approved',
            orderId: id,
          });

          await sendEmail({
            category: 'order',
            to: approvedOrder.customerEmail,
            subject: `Return Approved - ${approvedOrder.orderNumber}`,
            html: emailHTML,
          });

          const { notifyCustomerReturnWhatsApp } = await import(
            '@/lib/whatsapp-order-notify'
          );
          await notifyCustomerReturnWhatsApp(approvedOrder, id, 'approved');
        }
      } catch (emailError) {
        console.error('[Admin Order API] Error sending return approval email:', emailError);
      }

      return NextResponse.json({
        success: true,
        order: {
          ...approvedOrder,
          _id: approvedOrder?._id?.toString(),
        },
        message: 'Return approved successfully',
      });
    }

    if (action === 'reject_return') {
      if (!rejectionReason) {
        return NextResponse.json(
          { error: 'Rejection reason is required' },
          { status: 400 }
        );
      }
      const rejectedOrder = await rejectReturn(id, rejectionReason);
      
      // Send email notification
      try {
        if (rejectedOrder) {
          const emailHTML = generateCancelReturnStatusEmailHTML({
            customerName: rejectedOrder.customerName,
            orderNumber: rejectedOrder.orderNumber,
            type: 'return',
            status: 'rejected',
            rejectionReason: rejectionReason,
            orderId: id,
          });

          await sendEmail({
            category: 'order',
            to: rejectedOrder.customerEmail,
            subject: `Return Request Rejected - ${rejectedOrder.orderNumber}`,
            html: emailHTML,
          });

          const { notifyCustomerReturnWhatsApp } = await import(
            '@/lib/whatsapp-order-notify'
          );
          await notifyCustomerReturnWhatsApp(
            rejectedOrder,
            id,
            'rejected',
            rejectionReason
          );
        }
      } catch (emailError) {
        console.error('[Admin Order API] Error sending return rejection email:', emailError);
      }

      return NextResponse.json({
        success: true,
        order: {
          ...rejectedOrder,
          _id: rejectedOrder?._id?.toString(),
        },
        message: 'Return rejected',
      });
    }

    // Update order status - prevent changes for cancelled orders
    if (orderStatus && orderStatus !== currentOrder.orderStatus) {
      if (currentOrder.orderStatus === 'cancelled') {
        return NextResponse.json(
          { error: 'Cannot update status for cancelled orders' },
          { status: 400 }
        );
      }
      
      // Handle cancellation - use cancelOrder function which handles Shiprocket cancellation
      if (orderStatus.toLowerCase() === 'cancelled') {
        const cancelledOrder = await cancelOrder(id, adminNotes);
        
        // Send email notification to customer
        try {
          if (cancelledOrder && cancelledOrder.customerEmail) {
            const isPaid = cancelledOrder.paymentStatus === 'paid';
            const emailHTML = generateCancelReturnStatusEmailHTML({
              customerName: cancelledOrder.customerName,
              orderNumber: cancelledOrder.orderNumber,
              type: 'cancel',
              status: 'approved',
              orderId: id,
              adminNotes: cancelledOrder.adminNotes || adminNotes || 'Order cancelled by admin',
              refundAmount: isPaid ? cancelledOrder.pricing?.total : undefined,
            });

            console.log('[Admin Order API] 📧 Sending cancellation email to customer:', cancelledOrder.customerEmail);
            
            const emailSent = await sendEmail({
              category: 'order',
              to: cancelledOrder.customerEmail,
              subject: `Order Cancelled - ${cancelledOrder.orderNumber}`,
              html: emailHTML,
            });

            if (emailSent) {
              console.log('[Admin Order API] ✅ Cancellation email sent successfully to:', cancelledOrder.customerEmail);
            } else {
              console.error('[Admin Order API] ❌ Failed to send cancellation email to:', cancelledOrder.customerEmail);
            }

            const { notifyCustomerCancelledWhatsApp } = await import(
              '@/lib/whatsapp-order-notify'
            );
            await notifyCustomerCancelledWhatsApp(
              cancelledOrder,
              id,
              isPaid
                ? `Refund of ₹${cancelledOrder.pricing?.total?.toLocaleString('en-IN') || ''} will be processed if payment was made.`
                : undefined
            );
          } else {
            console.warn('[Admin Order API] ⚠️ Cannot send email: cancelledOrder or customerEmail is missing', {
              hasOrder: !!cancelledOrder,
              customerEmail: cancelledOrder?.customerEmail,
            });
          }
        } catch (emailError: any) {
          console.error('[Admin Order API] ❌ Error sending cancellation email:', {
            error: emailError.message,
            stack: emailError.stack,
            customerEmail: cancelledOrder?.customerEmail,
          });
          // Don't fail the request if email fails
        }

        const hadShiprocketShipment = Boolean(
          (currentOrder.tracking as { shiprocketShipmentId?: number })?.shiprocketShipmentId ||
            (currentOrder as { shiprocketSync?: { shipmentId?: number; success?: boolean } }).shiprocketSync
              ?.shipmentId
        );

        return NextResponse.json({
          success: true,
          order: {
            ...cancelledOrder,
            _id: cancelledOrder?._id?.toString(),
          },
          message: hadShiprocketShipment
            ? 'Order cancelled successfully. Shiprocket shipment cancelled.'
            : 'Order cancelled successfully',
        });
      }
      
      const statusNormalized = String(orderStatus || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_');
      const isReadyForPickup = statusNormalized === 'ready_for_pickup';
      const shiprocketOn = isShiprocketEnabled();
      const deferStatusUpdate = isReadyForPickup && shiprocketOn;

      if (!deferStatusUpdate) {
        await updateOrderStatus(id, orderStatus, adminNotes);

        if (isReadyForPickup && !shiprocketOn) {
          const warning =
            'Shiprocket is OFF on server (set SHIPROCKET_ENABLED=true + credentials). Order status saved but no shipment created.';
          console.warn(`[Shiprocket] ${warning}`);
          shiprocketSync = { attempted: false, enabled: false, success: false, warning };
          await saveShiprocketSync(id, shiprocketSync);
        }
      }

      // Handle "Ready for Pickup" status - Create Shiprocket order and schedule pickup
      if (isReadyForPickup && shiprocketOn) {
        const pickupStartTime = Date.now();
        console.log('[Ready for Pickup] ========== PICKUP GENERATION START ==========');
        console.log('[Ready for Pickup] Timestamp:', new Date().toISOString());
        console.log('[Ready for Pickup] 📦 Order Details:', {
          orderId: id,
          orderNumber: currentOrder.orderNumber,
          customerName: currentOrder.customerName,
          customerEmail: currentOrder.customerEmail,
          paymentMethod: currentOrder.payment?.paymentMethod,
          total: `₹${currentOrder.pricing?.total?.toLocaleString('en-IN')}`,
        });
        console.log('[Ready for Pickup] 📍 Shipping Address:', {
          name: currentOrder.shippingAddress?.name,
          city: currentOrder.shippingAddress?.city,
          state: currentOrder.shippingAddress?.state,
          pincode: currentOrder.shippingAddress?.postalCode,
          phone: currentOrder.shippingAddress?.phone,
        });
        
        try {
          const {
            createShiprocketOrder,
            requestShiprocketPickup,
            generateShiprocketAWB,
          } = await import('@/lib/shiprocket');
          const { db } = await connectToDatabase();
          
          // Check if Shiprocket order already exists
          const existingShipmentId = (currentOrder.tracking as any)?.shiprocketShipmentId;
          console.log('[Ready for Pickup] Existing Shipment ID:', existingShipmentId || 'None (New Order)');
          
          if (!existingShipmentId) {
            // Fetch product details for items
            const { db } = await connectToDatabase();
            const itemsWithProducts = await Promise.all(
              currentOrder.items.map(async (item: any) => {
                let product = null;
                if (item.productId) {
                  try {
                    product = await db.collection('products').findOne({
                      _id: new ObjectId(item.productId),
                    });
                  } catch (error) {
                    // Product not found, use defaults
                  }
                }
                
                return {
                  productName: item.productName,
                  sku: item.sku || product?.sku,
                  quantity: item.quantity,
                  price: item.price,
                  total: item.price * item.quantity,
                  weight: product?.weight || item.weight || 0.5,
                  dimensions: product?.dimensions || item.dimensions,
                  length: product?.length || item.length || 10,
                  breadth: product?.breadth || item.breadth || 10,
                  height: product?.height || item.height || 10,
                  hsn: product?.hsn || item.hsn,
                  vendorId: normalizeId(item.vendorId || product?.vendorId),
                  vendorPickupAddressId: normalizeId(product?.vendorPickupAddressId),
                  warehouseId: normalizeId(product?.warehouseId),
                };
              })
            );
            
            console.log('[Ready for Pickup] 🛒 Order Items:', {
              itemsCount: itemsWithProducts.length,
              items: itemsWithProducts.map(item => ({
                name: item.productName,
                sku: item.sku,
                qty: item.quantity,
                price: item.price,
                weight: item.weight,
                dimensions: `${item.length}x${item.breadth}x${item.height} cm`,
              })),
            });
            
            // Check serviceability to get fastest courier
            const { checkShiprocketServiceability, generateShiprocketAWB } = await import('@/lib/shiprocket');
            
            // Calculate total weight
            const totalWeight = itemsWithProducts.reduce((sum, item) => {
              let itemWeight = item.weight || 0.5;
              if (itemWeight > 1000) itemWeight = itemWeight / 1000;
              if (itemWeight < 0.5) itemWeight = 0.5;
              return sum + (itemWeight * item.quantity);
            }, 0);
            
            console.log('[Ready for Pickup] ⚖️ Total Package Weight:', `${totalWeight.toFixed(2)} kg`);
            
            const preferredVendorId = isVendor(currentUser) ? currentUser.id : undefined;
            const { vendorId: pickupVendorId, pickupAddress: vendorPickupAddress } =
              await resolveVendorPickupAddress(db, itemsWithProducts, preferredVendorId);

            if (!vendorPickupAddress) {
              const err =
                'No valid pickup address found. Go to Profile → Pickup Addresses and add a complete address with house/flat/road number (e.g. House No 12, MG Road).';
              shiprocketSync = { attempted: true, enabled: true, success: false, error: err };
              await saveShiprocketSync(id, shiprocketSync);
              return readyForPickupFailedResponse(currentOrder, err, shiprocketSync);
            }

            console.log('[Ready for Pickup] 🏭 Pickup Source:', {
              vendorId: pickupVendorId || preferredVendorId || 'None',
              source: 'vendor_profile',
              vendorPickupLocation: vendorPickupAddress.pickupLocation,
              vendorPickupPincode: vendorPickupAddress.pincode,
              vendorPickupAddressId:
                itemsWithProducts.find((item) => item.vendorPickupAddressId)?.vendorPickupAddressId || null,
            });
            
            // Check serviceability to get fastest courier
            console.log('[Ready for Pickup] 🔍 Checking courier serviceability...', {
              pincode: currentOrder.shippingAddress.postalCode,
              weight: totalWeight,
              codAmount: isCodPayment(currentOrder.payment.paymentMethod) ? currentOrder.pricing.total : 0,
              pickupPincode: vendorPickupAddress.pincode,
            });

            const serviceabilityResult = await checkShiprocketServiceability(
              currentOrder.shippingAddress.postalCode,
              vendorPickupAddress.pincode,
              totalWeight,
              isCodPayment(currentOrder.payment.paymentMethod) ? currentOrder.pricing.total : 0
            );
            
            console.log('[Ready for Pickup] 📋 Serviceability Result:', {
              isServiceable: serviceabilityResult.isServiceable,
              couriersAvailable: serviceabilityResult.couriers.length,
              couriers: serviceabilityResult.couriers.slice(0, 5).map(c => ({
                id: c.courierId,
                name: c.courierName,
                days: c.estimatedDays,
                rate: `₹${c.rate}`,
              })),
              ...(serviceabilityResult.couriers.length > 5 && { moreAvailable: serviceabilityResult.couriers.length - 5 }),
            });
            
            // Prefer checkout courier only when it is still serviceable for THIS pickup pin.
            // Checkout may have used a different/wrong source pin — forcing that courier made
            // vendor Ready for Pickup fail while Super Admin auto-assign still succeeded.
            let fastestCourierId: number | undefined = undefined;
            let fastestCourierName: string | undefined = undefined;
            const checkoutCourier = (currentOrder as any).selectedCourier as
              | {
                  courierId?: number;
                  courierName?: string;
                  rate?: number;
                  estimatedDays?: number;
                }
              | undefined;
            const { resolveCourierForShipment, selectCheapestCourier } = await import(
              '@/lib/shiprocket'
            );
            const liveCouriers = serviceabilityResult.couriers || [];
            const checkoutStillServiceable = !!(
              checkoutCourier?.courierId &&
              liveCouriers.some(c => c.courierId === checkoutCourier.courierId)
            );
            const lockedCourier = checkoutStillServiceable
              ? resolveCourierForShipment(
                  liveCouriers,
                  checkoutCourier?.courierId,
                  checkoutCourier
                )
              : selectCheapestCourier(liveCouriers);
            if (!checkoutStillServiceable && checkoutCourier?.courierId) {
              console.warn(
                '[Ready for Pickup] Checkout courier not serviceable for primary pickup pin — using cheapest live courier first',
                {
                  checkoutCourierId: checkoutCourier.courierId,
                  pickupPincode: vendorPickupAddress.pincode,
                  deliveryPincode: currentOrder.shippingAddress.postalCode,
                }
              );
            }
            if (lockedCourier) {
              fastestCourierId = lockedCourier.courierId;
              fastestCourierName = lockedCourier.courierName;
              console.log('[Ready for Pickup] 🚚 Courier Selected:', {
                courierId: fastestCourierId,
                courierName: fastestCourierName,
                rate: lockedCourier.rate,
                source: checkoutStillServiceable
                  ? 'checkout-locked'
                  : 'pickup-cheapest-for-primary-pin',
                checkoutCourierId: checkoutCourier?.courierId || 'none',
                checkoutRate: checkoutCourier?.rate ?? null,
              });
            } else {
              console.warn('[Ready for Pickup] ⚠️ No checkout courier and no serviceable couriers found!');
            }
            
            // Create Shiprocket order
            console.log('[Ready for Pickup] 📤 Creating Shiprocket order...');
            const shiprocketResult = await createShiprocketOrder({
              orderId: id,
              orderNumber: currentOrder.orderNumber,
              orderDate: currentOrder.createdAt,
              items: itemsWithProducts,
              shippingAddress: currentOrder.shippingAddress,
              billingAddress: currentOrder.billingAddress,
              pricing: currentOrder.pricing,
              paymentMethod: currentOrder.payment.paymentMethod,
              pickupAddress: vendorPickupAddress,
            });
            
            if (shiprocketResult.success) {
              console.log('[Ready for Pickup] ✅ Shiprocket Order Created:', {
                shipmentId: shiprocketResult.shipmentId,
                shiprocketOrderId: shiprocketResult.shiprocketOrderId,
                courierName: shiprocketResult.courierName || 'Not assigned yet',
                awbCode: shiprocketResult.awbCode || 'Not assigned yet',
              });
            } else {
              console.error('[Ready for Pickup] ❌ Shiprocket Order Creation Failed:', {
                error: shiprocketResult.error,
              });
            }
            
            if (shiprocketResult.success && shiprocketResult.shipmentId) {
              // Same workflow as Super Admin: try checkout-locked courier, then Shiprocket auto-assign.
              // Vendors previously hard-failed on the first AWB error (e.g. courier unavailable for primary pin).
              let assignedCourierName = shiprocketResult.courierName || fastestCourierName;
              let awbCode = shiprocketResult.awbCode;
              let awbResult: any = null;

              const tryAssignAwb = async (courierId?: number) => {
                console.log('[Ready for Pickup] 🎫 Generating AWB (Air Waybill)...', {
                  shipmentId: shiprocketResult.shipmentId,
                  courierId: courierId || 'auto',
                  courierName: fastestCourierName || 'auto',
                });
                const awbStartTime = Date.now();
                const result = await generateShiprocketAWB(
                  shiprocketResult.shipmentId!,
                  courierId
                );
                console.log('[Ready for Pickup] AWB attempt result:', {
                  success: result.success,
                  awbCode: result.awbCode || null,
                  error: result.error || null,
                  courierId: courierId || 'auto',
                  duration: `${Date.now() - awbStartTime}ms`,
                });
                return result;
              };

              if (fastestCourierId) {
                awbResult = await tryAssignAwb(fastestCourierId);
              }
              if ((!awbResult || !awbResult.success || !awbResult.awbCode) && !awbCode) {
                console.warn(
                  '[Ready for Pickup] ⚠️ Checkout/preferred courier AWB failed — retrying Shiprocket auto-assign (admin parity)'
                );
                awbResult = await tryAssignAwb(undefined);
              }

              if (awbResult?.success) {
                if (awbResult.courierName) assignedCourierName = awbResult.courierName;
                if (awbResult.awbCode) awbCode = awbResult.awbCode;
                console.log('[Ready for Pickup] ✅ AWB Generated Successfully:', {
                  awbCode,
                  courierName: assignedCourierName,
                  courierId: fastestCourierId || 'auto',
                });
              }

              if (!awbCode) {
                const awbErr =
                  awbResult?.error ||
                  'AWB could not be assigned after checkout courier and auto-assign attempts. Please try again or contact support.';
                console.error('[Ready for Pickup] ❌ AWB Generation Failed after retries:', {
                  error: awbErr,
                  shipmentId: shiprocketResult.shipmentId,
                });
                shiprocketSync = {
                  attempted: true,
                  enabled: true,
                  success: false,
                  error: awbErr,
                  shipmentId: shiprocketResult.shipmentId,
                  courierName: fastestCourierName,
                  pickupSource: shiprocketResult.pickupSource || 'vendor_profile',
                  pickupLocationUsed: shiprocketResult.pickupLocationUsed,
                };
                await saveShiprocketSync(id, shiprocketSync);
                return readyForPickupFailedResponse(currentOrder, awbErr, shiprocketSync);
              }
              
              // Download and store shipping label PDF
              let labelPdfUrl: string | undefined = undefined;
              console.log('[Ready for Pickup] 🏷️ Downloading shipping label...');
              try {
                const { downloadShiprocketLabel } = await import('@/lib/shiprocket');
                // Pass AWB code if available
                const labelResult = await downloadShiprocketLabel(
                  shiprocketResult.shipmentId,
                  awbCode || undefined
                );
                
                if (labelResult.success) {
                  if (labelResult.labelUrl) {
                    labelPdfUrl = labelResult.labelUrl;
                  } else if (labelResult.labelPdf) {
                    // Store base64 PDF in database or convert to URL
                    // For now, we'll store the URL if available, otherwise we'll generate it on-demand
                    labelPdfUrl = labelResult.labelPdf; // Store as base64 for now
                  }
                  console.log('[Ready for Pickup] ✅ Shipping label downloaded');
                } else {
                  console.warn('[Ready for Pickup] ⚠️ Label download failed:', labelResult.error);
                }
              } catch (labelError) {
                console.error('[Ready for Pickup] ⚠️ Label download error (non-critical):', labelError);
                // Don't fail the update if label download fails - can be generated later
              }

              // Update tracking with Shiprocket shipment ID, order ID, courier, AWB, and label
              await updateTrackingInfo(id, {
                ...currentOrder.tracking,
                shiprocketShipmentId: shiprocketResult.shipmentId,
                shiprocketOrderId: awbResult?.orderId || shiprocketResult.shiprocketOrderId, // Store numeric order_id for cancellation
                courierName: assignedCourierName,
                trackingNumber: awbCode,
                labelPdfUrl: labelPdfUrl,
                labelGeneratedAt: labelPdfUrl ? new Date() : undefined,
              });
              
              // Request pickup
              console.log('[Ready for Pickup] 📅 Scheduling pickup...');
              const pickupResult = await requestShiprocketPickup(shiprocketResult.shipmentId);
              
              if (pickupResult.success) {
                await updateOrderStatus(id, orderStatus, adminNotes);

                // Store pickup schedule in order and ensure tracking info is updated
                await db.collection('orders').updateOne(
                  { _id: new ObjectId(id) },
                  {
                    $set: {
                      pickupScheduledDate: pickupResult.pickupScheduledDate,
                      pickupScheduledTime: pickupResult.pickupScheduledTime,
                      readyForPickupAt: new Date(),
                      'tracking.shiprocketShipmentId': shiprocketResult.shipmentId,
                      'tracking.shiprocketOrderId': awbResult?.orderId || shiprocketResult.shiprocketOrderId, // Store numeric order_id for cancellation
                      'tracking.courierName': assignedCourierName || pickupResult.courierName,
                      'tracking.trackingNumber': awbCode,
                      'tracking.labelPdfUrl': labelPdfUrl,
                      'tracking.labelGeneratedAt': labelPdfUrl ? new Date() : undefined,
                      updatedAt: new Date(),
                    },
                  }
                );
                
                const pickupEndTime = Date.now();
                const pickupDuration = pickupEndTime - pickupStartTime;
                
                console.log('[Ready for Pickup] 🎉 PICKUP GENERATION COMPLETE:', {
                  orderNumber: currentOrder.orderNumber,
                  shipmentId: shiprocketResult.shipmentId,
                  awbCode: awbCode,
                  courierName: assignedCourierName,
                  pickupDate: pickupResult.pickupScheduledDate,
                  pickupTime: pickupResult.pickupScheduledTime,
                  labelGenerated: !!labelPdfUrl,
                  duration: `${pickupDuration}ms`,
                });
                console.log('[Ready for Pickup] ==========================================');

                shiprocketSync = {
                  attempted: true,
                  enabled: true,
                  success: true,
                  shipmentId: shiprocketResult.shipmentId,
                  shiprocketOrderId: awbResult?.orderId || shiprocketResult.shiprocketOrderId,
                  awbCode: awbCode || undefined,
                  courierName: assignedCourierName || undefined,
                  pickupSource: shiprocketResult.pickupSource || 'vendor_profile',
                  pickupLocationUsed: shiprocketResult.pickupLocationUsed,
                };
                await saveShiprocketSync(id, shiprocketSync);
                
                // Fetch initial tracking data after pickup is scheduled
                setImmediate(async () => {
                  try {
                    console.log('[Ready for Pickup] 📡 Fetching initial tracking data...');
                    const { trackShiprocketShipment } = await import('@/lib/shiprocket');
                    const trackingResult = await trackShiprocketShipment(shiprocketResult.shipmentId);
                    if (trackingResult.success && trackingResult.trackingData) {
                      await updateTrackingInfo(id, {
                        currentStatus: trackingResult.currentStatus || trackingResult.status,
                        trackingEvents: trackingResult.trackingData.events,
                        estimatedDelivery: trackingResult.trackingData.estimatedDelivery 
                          ? new Date(trackingResult.trackingData.estimatedDelivery) 
                          : undefined,
                      });
                      console.log('[Ready for Pickup] ✅ Initial tracking data updated');
                    }
                  } catch (trackingError) {
                    console.error('[Ready for Pickup] ⚠️ Error fetching initial tracking (non-critical):', trackingError);
                    // Don't fail the update if tracking fetch fails
                  }
                });
              } else {
                const pickupEndTime = Date.now();
                const err = pickupResult.error || 'Pickup scheduling failed';
                console.error('[Ready for Pickup] ❌ Pickup Scheduling Failed:', {
                  error: err,
                  shipmentId: shiprocketResult.shipmentId,
                  duration: `${pickupEndTime - pickupStartTime}ms`,
                });
                console.log('[Ready for Pickup] ==========================================');
                shiprocketSync = {
                  attempted: true,
                  enabled: true,
                  success: false,
                  error: err,
                  shipmentId: shiprocketResult.shipmentId,
                  awbCode: awbCode || undefined,
                  courierName: assignedCourierName || undefined,
                  pickupSource: shiprocketResult.pickupSource || 'vendor_profile',
                  pickupLocationUsed: shiprocketResult.pickupLocationUsed,
                };
                await saveShiprocketSync(id, shiprocketSync);
                return readyForPickupFailedResponse(currentOrder, err, shiprocketSync);
              }
            } else {
              const pickupEndTime = Date.now();
              const err = shiprocketResult.error || 'Shiprocket order creation failed';
              console.error('[Ready for Pickup] ❌ Shiprocket order creation failed - cannot proceed:', {
                error: err,
                duration: `${pickupEndTime - pickupStartTime}ms`,
              });
              console.log('[Ready for Pickup] ==========================================');
              shiprocketSync = {
                attempted: true,
                enabled: true,
                success: false,
                error: err,
                pickupSource: shiprocketResult.pickupSource || 'vendor_profile_failed',
                pickupLocationUsed: shiprocketResult.pickupLocationUsed,
                pickupLocationRequested: shiprocketResult.pickupLocationRequested || vendorPickupAddress.pickupLocation,
              };
              await saveShiprocketSync(id, shiprocketSync);
              return readyForPickupFailedResponse(currentOrder, err, shiprocketSync);
            }
          } else {
            // Reuse the existing shipment, but never schedule pickup without an AWB.
            let existingAwbCode =
              (currentOrder.tracking as any)?.awbCode ||
              currentOrder.tracking?.trackingNumber;
            if (!existingAwbCode) {
              console.log('[Ready for Pickup] Existing shipment has no AWB — retrying assignment', {
                shipmentId: existingShipmentId,
              });
              const awbResult = await generateShiprocketAWB(Number(existingShipmentId));
              if (!awbResult.success || !awbResult.awbCode) {
                const awbError =
                  awbResult.error ||
                  'Shiprocket shipment is still NEW because no courier AWB could be assigned.';
                shiprocketSync = {
                  attempted: true,
                  enabled: true,
                  success: false,
                  error: awbError,
                  shipmentId: Number(existingShipmentId),
                  courierName: awbResult.courierName,
                };
                await saveShiprocketSync(id, shiprocketSync);
                return readyForPickupFailedResponse(currentOrder, awbError, shiprocketSync);
              }
              existingAwbCode = awbResult.awbCode;
              await updateTrackingInfo(id, {
                ...currentOrder.tracking,
                shiprocketShipmentId: Number(existingShipmentId),
                trackingNumber: awbResult.awbCode,
                courierName:
                  awbResult.courierName || currentOrder.tracking?.courierName,
              });
            }

            console.log('[Ready for Pickup] ℹ️ Shipment and AWB exist, scheduling pickup...');
            const pickupResult = await requestShiprocketPickup(existingShipmentId);
            
            if (pickupResult.success) {
              await updateOrderStatus(id, orderStatus, adminNotes);

              await db.collection('orders').updateOne(
                { _id: new ObjectId(id) },
                {
                  $set: {
                    pickupScheduledDate: pickupResult.pickupScheduledDate,
                    pickupScheduledTime: pickupResult.pickupScheduledTime,
                    readyForPickupAt: new Date(),
                    updatedAt: new Date(),
                  },
                }
              );
              
              const pickupEndTime = Date.now();
              console.log('[Ready for Pickup] ✅ Existing Shipment - Pickup Rescheduled:', {
                shipmentId: existingShipmentId,
                pickupDate: pickupResult.pickupScheduledDate,
                pickupTime: pickupResult.pickupScheduledTime,
                duration: `${pickupEndTime - pickupStartTime}ms`,
              });
              console.log('[Ready for Pickup] ==========================================');
            } else {
              const pickupEndTime = Date.now();
              const err = pickupResult.error || 'Pickup scheduling failed';
              console.error('[Ready for Pickup] ❌ Pickup Rescheduling Failed:', {
                error: err,
                shipmentId: existingShipmentId,
                duration: `${pickupEndTime - pickupStartTime}ms`,
              });
              console.log('[Ready for Pickup] ==========================================');
              shiprocketSync = {
                attempted: true,
                enabled: true,
                success: false,
                error: err,
                shipmentId: existingShipmentId,
              };
              await saveShiprocketSync(id, shiprocketSync);
              return readyForPickupFailedResponse(currentOrder, err, shiprocketSync);
            }
          }
        } catch (shiprocketError: any) {
          const pickupEndTime = Date.now();
          const err = shiprocketError?.message || String(shiprocketError);
          console.error('[Ready for Pickup] ❌ PICKUP GENERATION ERROR:', {
            error: err,
            stack: shiprocketError.stack,
            orderNumber: currentOrder.orderNumber,
            duration: `${pickupEndTime - pickupStartTime}ms`,
          });
          console.log('[Ready for Pickup] ==========================================');
          shiprocketSync = { attempted: true, enabled: true, success: false, error: err };
          await saveShiprocketSync(id, shiprocketSync);
          return readyForPickupFailedResponse(currentOrder, err, shiprocketSync);
        }
      }
      
      // Auto-generate AWB when order is packed or shipped (if Shiprocket enabled and AWB not yet generated)
      if ((orderStatus === 'packed' || orderStatus === 'shipped') && isShiprocketEnabled()) {
        try {
          const shipmentId = (currentOrder.tracking as any)?.shiprocketShipmentId;
          const existingAwbCode = (currentOrder.tracking as any)?.awbCode || currentOrder.tracking?.trackingNumber;
          
          // Generate AWB only if shipment_id exists but AWB is not yet generated
          if (shipmentId && !existingAwbCode) {
            console.log('[Admin Order API] 🔄 Auto-generating AWB for order status change', {
              orderId: params.id,
              shipmentId,
              newStatus: updatedData.status,
              existingAwbCode: existingAwbCode || 'None',
              timestamp: new Date().toISOString(),
            });
            
            const { generateShiprocketAWB } = await import('@/lib/shiprocket');
            const awbAutoStartTime = Date.now();
            const awbResult = await generateShiprocketAWB(shipmentId);
            const awbAutoEndTime = Date.now();
            const awbAutoDuration = awbAutoEndTime - awbAutoStartTime;
            
            console.log('[Admin Order API] 📊 Auto AWB generation result', {
              orderId: params.id,
              success: awbResult.success,
              awbCode: awbResult.awbCode,
              courierId: awbResult.courierId,
              courierName: awbResult.courierName,
              error: awbResult.error,
              duration: `${awbAutoDuration}ms`,
              timestamp: new Date().toISOString(),
            });
            
            if (awbResult.success && awbResult.awbCode) {
              console.log('[Admin Order API] ✅ Auto AWB generated successfully, updating order tracking', {
                orderId: params.id,
                awbCode: awbResult.awbCode,
              });
              // Update tracking with AWB details
              await updateTrackingInfo(id, {
                trackingNumber: awbResult.awbCode,
                courierName: awbResult.courierName,
                estimatedDelivery: currentOrder.tracking?.estimatedDelivery,
                shippedAt: orderStatus === 'shipped' ? new Date() : currentOrder.tracking?.shippedAt,
                deliveredAt: currentOrder.tracking?.deliveredAt,
              });
              
              // Also update Shiprocket-specific fields
              const { db } = await connectToDatabase();
              await db.collection('orders').updateOne(
                { _id: new ObjectId(id) },
                {
                  $set: {
                    'tracking.awbCode': awbResult.awbCode,
                    'tracking.courierId': awbResult.courierId,
                    'tracking.courierName': awbResult.courierName,
                    updatedAt: new Date(),
                  },
                }
              );
            }
          }
        } catch (awbError) {
          console.error('[Admin Order API] ❌ Error auto-generating AWB:', {
            orderId: params.id,
            error: awbError,
            shipmentId,
            timestamp: new Date().toISOString(),
          });
          // Don't fail the status update if AWB generation fails
        }
      }
      
      // Await delivery so serverless runtimes do not stop before the email is sent.
      // Note: Cancellation emails are already sent in the cancellation handler above
      try {
        const updatedOrderForEmail = await getOrderById(id);
        if (updatedOrderForEmail) {
          // Skip email for cancelled status (already sent in cancellation handler)
          if (orderStatus && orderStatus.toLowerCase() === 'cancelled') {
            return;
          }
          
          // For other status changes, send regular status update email
          if (orderStatus) {
            // For other status changes, send regular status update email
            const emailHTML = generateOrderStatusUpdateEmailHTML({
              customerName: updatedOrderForEmail.customerName,
              orderNumber: updatedOrderForEmail.orderNumber,
              orderStatus: orderStatus,
              orderId: id,
              tracking: updatedOrderForEmail.tracking,
            });

              // Invoice is available as HTML at /api/invoice/[orderId] for shipped/delivered orders
              // Email already contains link to download invoice, no PDF attachment needed

            const emailSent = await sendEmail({
              category: 'order',
              to: updatedOrderForEmail.customerEmail,
              subject: `Order Status Update - ${updatedOrderForEmail.orderNumber}`,
              html: emailHTML,
            });

            if (emailSent) {
              console.log('[Admin Order API] Status update email sent to:', updatedOrderForEmail.customerEmail);
            } else {
              console.error('[Admin Order API] Status update email failed for:', updatedOrderForEmail.customerEmail);
            }

            const { notifyCustomerOrderStatusWhatsApp } = await import(
              '@/lib/whatsapp-order-notify'
            );
            await notifyCustomerOrderStatusWhatsApp(
              updatedOrderForEmail,
              id,
              orderStatus
            );
          }
        }
      } catch (emailError) {
        console.error('[Admin Order API] Error sending status update email:', emailError);
        // Don't fail the update if email fails
      }
    }

    // Update payment status
    if (paymentStatus && paymentStatus !== currentOrder.paymentStatus) {
      const paymentInfo: any = {};
      if (refundAmount) paymentInfo.refundAmount = refundAmount;
      if (refundReason) paymentInfo.refundReason = refundReason;
      
      await updatePaymentStatus(id, paymentStatus, paymentInfo);
      
      // Send email notification for payment status change (fire and forget)
      setImmediate(async () => {
      try {
        const updatedOrderForEmail = await getOrderById(id);
        const payment = await getPaymentByOrderId(id);
        
        if (updatedOrderForEmail) {
          const emailHTML = generatePaymentStatusUpdateEmailHTML({
            customerName: updatedOrderForEmail.customerName,
            orderNumber: updatedOrderForEmail.orderNumber,
            paymentStatus: paymentStatus,
            paymentMethod: updatedOrderForEmail.payment?.paymentMethod || 'cod',
              actualPaymentMethod: updatedOrderForEmail.payment?.actualPaymentMethod || (updatedOrderForEmail.payment?.paymentMethod === 'cod' ? 'Cash on Delivery' : 'COD'),
            amount: updatedOrderForEmail.pricing.total,
            orderId: id,
            paymentId: payment?.razorpayPaymentId || payment?.transactionId,
          });

          await sendEmail({
            category: 'order',
            to: updatedOrderForEmail.customerEmail,
            subject: `Payment Status Update - ${updatedOrderForEmail.orderNumber}`,
            html: emailHTML,
          });

          console.log('[Admin Order API] Payment status update email sent to:', updatedOrderForEmail.customerEmail);
        }
      } catch (emailError) {
        console.error('[Admin Order API] Error sending payment status update email:', emailError);
        // Don't fail the update if email fails
      }
      });
    }

    // Update tracking info
    if (tracking) {
      await updateTrackingInfo(id, tracking);
    }

    // Update admin notes if provided
    if (adminNotes !== undefined) {
      const { db } = await connectToDatabase();
      await db.collection('orders').updateOne(
        { _id: new ObjectId(id) },
        { 
          $set: { 
            adminNotes,
            updatedAt: new Date(),
          } 
        }
      );
    }

    // Fetch updated order
    const updatedOrder = await getOrderById(id);

    return NextResponse.json({
      success: true,
      order: {
        ...updatedOrder,
        _id: updatedOrder?._id?.toString(),
      },
      message:
        shiprocketSync && !shiprocketSync.success && shiprocketSync.error
          ? `Order updated but Shiprocket failed: ${shiprocketSync.error}`
          : shiprocketSync?.warning
            ? `Order updated. ${shiprocketSync.warning}`
            : 'Order updated successfully',
      shiprocket: shiprocketSync,
    });
  } catch (error: any) {
    console.error('[Admin Order API] Error updating order:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update order' },
      { status: 500 }
    );
  }
}

// DELETE - Cancel order
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const currentUser = getUserFromRequest(request);
    
    // Check authentication
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }
    
    // Only allow admins and vendors
    if (!isAdmin(currentUser) && !isVendor(currentUser)) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 403 }
      );
    }
    
    // Check authorization - vendors can only cancel orders containing their products
    if (isVendor(currentUser)) {
      const currentOrder = await getOrderById(id);
      if (!currentOrder) {
        return NextResponse.json(
          { error: 'Order not found' },
          { status: 404 }
        );
      }
      
      const hasVendorItem = currentOrder.items?.some((item: any) => 
        item.vendorId && item.vendorId.toString() === currentUser.id
      );
      
      if (!hasVendorItem) {
        return NextResponse.json(
          { error: 'Access denied. You can only cancel orders containing your products.' },
          { status: 403 }
        );
      }
    }

    const body = await request.json().catch(() => ({}));
    const { reason } = body;

    const cancelledOrder = await cancelOrder(id, reason);

    // Send email notification to customer
    try {
      if (cancelledOrder && cancelledOrder.customerEmail) {
        const isPaid = cancelledOrder.paymentStatus === 'paid';
        const emailHTML = generateCancelReturnStatusEmailHTML({
          customerName: cancelledOrder.customerName,
          orderNumber: cancelledOrder.orderNumber,
          type: 'cancel',
          status: 'approved',
          orderId: id,
          adminNotes: cancelledOrder.adminNotes || reason || 'Order cancelled by admin',
          refundAmount: isPaid ? cancelledOrder.pricing?.total : undefined,
        });

        console.log('[Admin Order API] 📧 Sending cancellation email to customer:', cancelledOrder.customerEmail);
        
        const emailSent = await sendEmail({
          category: 'order',
          to: cancelledOrder.customerEmail,
          subject: `Order Cancelled - ${cancelledOrder.orderNumber}`,
          html: emailHTML,
        });

        if (emailSent) {
          console.log('[Admin Order API] ✅ Cancellation email sent successfully to:', cancelledOrder.customerEmail);
        } else {
          console.error('[Admin Order API] ❌ Failed to send cancellation email to:', cancelledOrder.customerEmail);
        }

        const { notifyCustomerCancelledWhatsApp } = await import(
          '@/lib/whatsapp-order-notify'
        );
        await notifyCustomerCancelledWhatsApp(
          cancelledOrder,
          id,
          isPaid
            ? `Refund of ₹${cancelledOrder.pricing?.total?.toLocaleString('en-IN') || ''} will be processed if payment was made.`
            : undefined
        );
      } else {
        console.warn('[Admin Order API] ⚠️ Cannot send email: cancelledOrder or customerEmail is missing', {
          hasOrder: !!cancelledOrder,
          customerEmail: cancelledOrder?.customerEmail,
        });
      }
    } catch (emailError: any) {
      console.error('[Admin Order API] ❌ Error sending cancellation email:', {
        error: emailError.message,
        stack: emailError.stack,
        customerEmail: cancelledOrder?.customerEmail,
      });
      // Don't fail the request if email fails
    }

    const hadShiprocketShipment = Boolean(
      (cancelledOrder?.tracking as { shiprocketShipmentId?: number })?.shiprocketShipmentId ||
        (cancelledOrder as { shiprocketSync?: { shipmentId?: number } })?.shiprocketSync?.shipmentId
    );

    return NextResponse.json({
      success: true,
      order: {
        ...cancelledOrder,
        _id: cancelledOrder?._id?.toString(),
      },
      message: hadShiprocketShipment
        ? 'Order cancelled successfully. Shiprocket shipment cancelled.'
        : 'Order cancelled successfully',
    });
  } catch (error: any) {
    console.error('[Admin Order API] Error cancelling order:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to cancel order' },
      { status: 500 }
    );
  }
}

