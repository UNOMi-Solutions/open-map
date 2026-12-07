import mongoose from "mongoose";
import User from "../models/User.js";
import { stripe } from "./stripeClient.js";
import { PRICE_MAP, PRICE_TO_PLAN } from "../stripePriceMap.js";

const dbReady = () => mongoose.connection?.readyState === 1;

/** Avoid hitting Stripe on every page load when a customer has no subscription. */
const emptySyncUntil = new Map();
const EMPTY_SYNC_TTL_MS = 5 * 60 * 1000;

function normalizeInterval(value) {
  if (value === "monthly" || value === "month") return "monthly";
  if (value === "yearly" || value === "year") return "yearly";
  return null;
}

function priceIdFromSubscription(subscription) {
  const item = subscription?.items?.data?.[0];
  if (!item) return null;
  if (typeof item.price === "string") return item.price;
  if (item.price?.id) return item.price.id;
  if (typeof item.plan === "string") return item.plan;
  if (item.plan?.id) return item.plan.id;
  return null;
}

/**
 * The plan summary the account settings page and pricing cards both read.
 * A user is paid only when a live Stripe subscription is stored on the account.
 */
export function subscriptionSummary(user) {
  const planKey = user?.plan && PRICE_MAP[user.plan] ? user.plan : null;
  const isPaid =
    !!planKey &&
    planKey !== "freeTrial" &&
    !!user.stripeSubscriptionId &&
    !!user.subscriptionStatus &&
    user.subscriptionStatus !== "canceled";

  return {
    plan: planKey,
    displayName: isPaid ? PRICE_MAP[planKey].displayName : "Free Trial",
    isPaid,
    interval: user?.subscriptionInterval || null,
    status: user?.subscriptionStatus || null,
    currentPeriodEnd: user?.currentPeriodEnd || null,
    cancelAtPeriodEnd: !!user?.cancelAtPeriodEnd,
  };
}

/**
 * Writes a Stripe subscription onto the user. Price IDs are the source of
 * truth; checkout metadata is the fallback when a price isn't in the map.
 */
export async function applySubscriptionToUser(user, subscription, fallback = {}) {
  if (!user || !subscription) return user;

  const priceId = priceIdFromSubscription(subscription);
  const mapped = priceId ? PRICE_TO_PLAN[priceId] : null;
  const plan =
    mapped?.plan ||
    (PRICE_MAP[fallback.plan] ? fallback.plan : null) ||
    (PRICE_MAP[subscription.metadata?.plan] ? subscription.metadata.plan : null);
  const interval =
    mapped?.interval ||
    normalizeInterval(fallback.interval) ||
    normalizeInterval(subscription.metadata?.interval);

  const item = subscription.items?.data?.[0];
  const periodEnd = subscription.current_period_end || item?.current_period_end;

  if (subscription.customer) user.stripeCustomerId = subscription.customer;
  user.stripeSubscriptionId = subscription.id;
  user.subscriptionStatus = subscription.status;
  user.cancelAtPeriodEnd = !!subscription.cancel_at_period_end;
  if (plan) user.plan = plan;
  if (interval) user.subscriptionInterval = interval;
  if (periodEnd) user.currentPeriodEnd = new Date(periodEnd * 1000);

  await user.save();
  return user;
}

/** Cancels every other live subscription so a repeated checkout can't bill twice. */
export async function cancelDuplicateSubscriptions(user, keepSubscriptionId) {
  if (!stripe || !user?.stripeCustomerId || !keepSubscriptionId) return;

  const listed = await stripe.subscriptions.list({
    customer: user.stripeCustomerId,
    status: "all",
    limit: 20,
  });

  const extras = listed.data.filter(
    (subscription) =>
      subscription.id !== keepSubscriptionId &&
      (subscription.status === "active" ||
        subscription.status === "trialing" ||
        subscription.status === "past_due")
  );

  for (const extra of extras) {
    try {
      await stripe.subscriptions.cancel(extra.id, { prorate: true });
    } catch (err) {
      console.error(`Failed to cancel duplicate subscription ${extra.id}:`, err.message);
    }
  }
}

const TERMINAL_SUBSCRIPTION_STATUSES = new Set(["canceled", "incomplete_expired"]);

function billingStopError(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/** The Stripe object is already gone or already canceled. */
function billingAlreadyStopped(err) {
  const code = err?.code || err?.raw?.code;
  if (code === "resource_missing") return true;
  const message = String(err?.message || "");
  return (
    /no such (customer|subscription|invoiceitem|invoice|subscription_schedule)/i.test(message) ||
    /already (been )?cancell?ed/i.test(message) ||
    /that is `?canceled`? or `?incomplete_expired/i.test(message)
  );
}

async function eachStripePage(fetchPage, onItem) {
  let startingAfter;
  for (;;) {
    const page = await fetchPage(startingAfter);
    for (const item of page.data || []) await onItem(item);
    if (!page.has_more) return;
    const lastId = page.data?.[page.data.length - 1]?.id;
    if (!lastId || lastId === startingAfter) {
      throw billingStopError(
        "Could not list every Stripe billing record for this account",
        "billing_stop_failed"
      );
    }
    startingAfter = lastId;
  }
}

function isBillableSubscription(subscription) {
  return !!subscription?.id && !TERMINAL_SUBSCRIPTION_STATUSES.has(subscription.status);
}

/** Every subscription on this customer that can still generate a charge. */
async function billableSubscriptionIds(customerId, subscriptionId) {
  const ids = new Set();

  if (customerId) {
    try {
      await eachStripePage(
        (startingAfter) =>
          stripe.subscriptions.list({
            customer: customerId,
            status: "all",
            limit: 100,
            ...(startingAfter ? { starting_after: startingAfter } : {}),
          }),
        (subscription) => {
          if (isBillableSubscription(subscription)) ids.add(subscription.id);
        }
      );
    } catch (err) {
      if (!billingAlreadyStopped(err)) throw err;
    }
  }

  // The id stored on the account can belong to a customer we no longer have
  // on file. Cancel that subscription too, when Stripe still has it.
  if (subscriptionId && !ids.has(subscriptionId)) {
    try {
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      if (isBillableSubscription(subscription)) ids.add(subscription.id);
    } catch (err) {
      if (!billingAlreadyStopped(err)) throw err;
    }
  }

  return [...ids];
}

async function cancelOpenSchedules(customerId) {
  try {
    await eachStripePage(
      (startingAfter) =>
        stripe.subscriptionSchedules.list({
          customer: customerId,
          limit: 100,
          ...(startingAfter ? { starting_after: startingAfter } : {}),
        }),
      async (schedule) => {
        if (schedule.status !== "active" && schedule.status !== "not_started") return;
        try {
          await stripe.subscriptionSchedules.cancel(schedule.id, {
            invoice_now: false,
            prorate: false,
          });
        } catch (err) {
          if (!billingAlreadyStopped(err)) throw err;
        }
      }
    );
  } catch (err) {
    if (!billingAlreadyStopped(err)) throw err;
  }
}

/**
 * Removes charges that are not a subscription renewal: pending invoice items
 * (these attach to the next invoice) and draft invoices, and turns off
 * automatic collection of invoices that are already open.
 */
async function clearUnbilledCharges(customerId) {
  try {
    await eachStripePage(
      (startingAfter) =>
        stripe.invoiceItems.list({
          customer: customerId,
          pending: true,
          limit: 100,
          ...(startingAfter ? { starting_after: startingAfter } : {}),
        }),
      async (item) => {
        try {
          await stripe.invoiceItems.del(item.id);
        } catch (err) {
          if (!billingAlreadyStopped(err)) throw err;
        }
      }
    );
  } catch (err) {
    if (!billingAlreadyStopped(err)) throw err;
  }

  for (const status of ["draft", "open"]) {
    try {
      await eachStripePage(
        (startingAfter) =>
          stripe.invoices.list({
            customer: customerId,
            status,
            limit: 100,
            ...(startingAfter ? { starting_after: startingAfter } : {}),
          }),
        async (invoice) => {
          try {
            if (status === "draft") {
              await stripe.invoices.del(invoice.id);
            } else if (invoice.auto_advance !== false) {
              await stripe.invoices.update(invoice.id, { auto_advance: false });
            }
          } catch (err) {
            if (!billingAlreadyStopped(err)) throw err;
          }
        }
      );
    } catch (err) {
      if (!billingAlreadyStopped(err)) throw err;
    }
  }
}

/**
 * Stops every future charge before an account is deleted.
 *
 * The subscription id on the user is not sufficient. A missed webhook or a
 * second checkout can leave another live subscription on the same Stripe
 * customer, and deleting the user removes the only link back to it. This
 * cancels every subscription that can still bill — including one set to end
 * at the period end, which would otherwise renew — then drops pending invoice
 * items and stops automatic collection of open invoices.
 *
 * Throws when Stripe cannot confirm that billing has stopped. The caller must
 * keep the account in that case.
 */
export async function stopBillingForDeletedAccount(user) {
  const customerId = user?.stripeCustomerId || null;
  const subscriptionId = user?.stripeSubscriptionId || null;
  if (!customerId && !subscriptionId) return;

  if (!stripe) {
    throw billingStopError("Stripe is not configured", "stripe_unavailable");
  }

  for (let pass = 0; pass < 4; pass++) {
    if (customerId) await cancelOpenSchedules(customerId);

    const ids = await billableSubscriptionIds(customerId, subscriptionId);
    if (ids.length) {
      console.log(
        `Account deletion: canceling ${ids.length} Stripe subscription(s)` +
          (customerId ? ` for ${customerId}` : "")
      );
    }
    for (const id of ids) {
      try {
        // invoice_now and prorate stay off so cancellation itself creates no charge.
        await stripe.subscriptions.cancel(id, { invoice_now: false, prorate: false });
      } catch (err) {
        if (!billingAlreadyStopped(err)) throw err;
      }
    }

    if (customerId) await clearUnbilledCharges(customerId);

    const leftover = await billableSubscriptionIds(customerId, subscriptionId);
    if (leftover.length === 0) return;
  }

  throw billingStopError(
    "Stripe subscriptions were still active after cancellation",
    "billing_stop_failed"
  );
}

/**
 * Copies the customer's live Stripe subscription onto the account when checkout
 * succeeded but the webhook never recorded it. No-op once a plan is stored.
 */
export async function syncUserSubscription(user) {
  if (!stripe || !dbReady() || !user?.stripeCustomerId) return user;
  if (user.plan && user.stripeSubscriptionId && user.subscriptionStatus) return user;

  const cacheKey = user._id.toString();
  if ((emptySyncUntil.get(cacheKey) || 0) > Date.now()) return user;

  const listed = await stripe.subscriptions.list({
    customer: user.stripeCustomerId,
    status: "all",
    limit: 20,
  });

  const live = listed.data
    .filter((subscription) =>
      ["active", "trialing", "past_due"].includes(subscription.status)
    )
    .sort((a, b) => (b.created || 0) - (a.created || 0));

  if (!live.length) {
    emptySyncUntil.set(cacheKey, Date.now() + EMPTY_SYNC_TTL_MS);
    return user;
  }

  const [keep, ...older] = live;
  await applySubscriptionToUser(user, keep);
  for (const extra of older) {
    try {
      await stripe.subscriptions.cancel(extra.id, { prorate: true });
    } catch (err) {
      console.error(`Failed to cancel duplicate subscription ${extra.id}:`, err.message);
    }
  }
  emptySyncUntil.delete(cacheKey);
  return user;
}

/** Resolves the account tied to a Stripe customer, email, or our own user id. */
export async function findBillingUser({ customerId, email, userId }) {
  if (!dbReady()) return null;

  if (userId && mongoose.isValidObjectId(userId)) {
    const byId = await User.findById(userId);
    if (byId) return byId;
  }
  if (customerId) {
    const byCustomer = await User.findOne({ stripeCustomerId: customerId });
    if (byCustomer) return byCustomer;
  }
  if (email) {
    return User.findOne({ email: String(email).toLowerCase() });
  }
  return null;
}
