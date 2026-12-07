/**
 * Stripe price IDs + display prices (match Figma "Manage Your Plan" design)
 * Create/update products in Stripe Dashboard to match these amounts.
 */
export const PRICE_MAP = {
  freeTrial: {
    monthly: null,
    yearly: null,
    displayName: "Free Trial",
    displayPriceMonthly: "Free Trial",
    displayPriceYearly: "Trial",
    features: ["1 Profile", "New Update Notifications", "With Ads"],
  },
  premium: {
    monthly: "price_1SzMYbDIOIsLjmCZifsr6s5N",
    yearly: "price_1SzMZdDIOIsLjmCZaiHM2yiy",
    displayName: "Premium",
    displayPriceMonthly: "$5",
    displayPriceYearly: "$48",
    features: ["1 Profile", "New Update Notifications", "Advanced Search", "24/7 Support", "No Ads"],
  },
  enterprise: {
    monthly: "price_1SzMbHDIOIsLjmCZOIrvPty3",
    yearly: "price_1SzMbhDIOIsLjmCZT3o6fGzR",
    displayName: "Enterprise",
    displayPriceMonthly: "$29",
    displayPriceYearly: "$278",
    features: ["10 Profiles", "New Update Notifications", "Advanced Search", "24/7 Support", "No Ads"],
  },
  agency: {
    monthly: "price_1SzMc1DIOIsLjmCZMqA1rKes",
    yearly: "price_1SzMcPDIOIsLjmCZ5jkjBKQw",
    displayName: "Agency",
    displayPriceMonthly: "$139",
    displayPriceYearly: "$1330",
    features: ["100 Profiles", "New Update Notifications", "Advanced Search", "24/7 VIP Support", "No Ads"],
  },
};
