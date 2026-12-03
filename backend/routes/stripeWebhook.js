import express from "express";
import Stripe from "stripe";
import dotenv from "dotenv";
import { PRICE_TO_PLAN } from "../stripePriceMap.js";
import { sendPaymentConfirmation } from "../emailService.js";
import {
  applySubscriptionToUser,
  cancelDuplicateSubscriptions,
  findBillingUser,
} from "../utils/subscriptionSync.js";

dotenv.config();

const router = express.Router();
const stripeKey = process.env.STRIPE_SECRET_KEY;
const stripe = stripeKey ? new Stripe(stripeKey) : null;

router.post("/", async (req, res) => {
  if (!stripe) return res.status(503).send("Stripe not configured");

  const sig = req.headers["stripe-signature"];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error("Webhook signature verification failed:", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        const customerEmail = session.customer_details?.email || session.customer_email;
        const customerId = session.customer || null;

        let subscription = null;
        if (session.subscription) {
          subscription = await stripe.subscriptions.retrieve(session.subscription);
        }

        const user = await findBillingUser({
          customerId,
          email: customerEmail,
          userId: session.client_reference_id || session.metadata?.userId,
        });

        if (user) {
          if (subscription) {
            await applySubscriptionToUser(user, subscription, {
              plan: session.metadata?.plan,
              interval: session.metadata?.interval,
            });
            await cancelDuplicateSubscriptions(user, subscription.id);
          } else {
            // One-time payment: just make sure the customer ID is linked.
            if (customerId && !user.stripeCustomerId) {
              user.stripeCustomerId = customerId;
              await user.save();
            }
          }
        } else {
          console.warn(`No OpenMap user found for ${customerEmail || customerId}; skipping DB update.`);
        }

        // Build confirmation details from the metadata/subscription.
        const item = subscription?.items?.data?.[0];
        const planName =
          PRICE_TO_PLAN[item?.price?.id]?.plan ||
          session.metadata?.plan ||
          (session.mode === "payment" ? "One-time payment" : "Subscription");
        const unitAmount = item?.price?.unit_amount ?? session.amount_total ?? 0;
        const currency = item?.price?.currency || session.currency || "usd";
        const interval = item?.price?.recurring?.interval || session.metadata?.interval || "month";

        if (customerEmail) {
          await sendPaymentConfirmation(customerEmail, {
            planName,
            amount: (unitAmount / 100).toFixed(2),
            currency,
            interval,
          });
        }
        break;
      }

      case "customer.subscription.updated": {
        const subscription = event.data.object;
        const user = await findBillingUser({
          customerId: subscription.customer,
          userId: subscription.metadata?.userId,
        });
        await applySubscriptionToUser(user, subscription);
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object;
        const user = await findBillingUser({
          customerId: subscription.customer,
          userId: subscription.metadata?.userId,
        });
        if (user) {
          // Canceling a duplicate must not wipe the subscription we kept.
          if (user.stripeSubscriptionId && user.stripeSubscriptionId !== subscription.id) {
            break;
          }
          const remaining = subscription.customer
            ? await stripe.subscriptions.list({
                customer: subscription.customer,
                status: "active",
                limit: 1,
              })
            : { data: [] };
          if (remaining.data[0]) {
            await applySubscriptionToUser(user, remaining.data[0]);
            break;
          }
          user.subscriptionStatus = "canceled";
          user.plan = null;
          user.stripeSubscriptionId = undefined;
          user.cancelAtPeriodEnd = false;
          await user.save();
        }
        break;
      }

      case "invoice.payment_succeeded":
        console.log("invoice.payment_succeeded:", event.data.object.id);
        break;

      default:
        console.log(`Unhandled Stripe event type: ${event.type}`);
    }
  } catch (err) {
    // Acknowledge receipt so Stripe doesn't retry indefinitely on our internal errors.
    console.error("Error handling webhook event:", err);
    return res.status(200).json({ received: true });
  }

  res.json({ received: true });
});

export default router;
