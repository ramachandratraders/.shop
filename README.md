# Ramachandra Traders — Shop Platform

**Status: In Development**

Online shopping platform for **Ramachandra Traders**, a tiles, paints, electricals,
sanitary and hardware shop.

It includes a customer website, an admin dashboard and Android/iOS mobile apps, all
connected to one backend so the catalogue, prices, orders and stock stay in sync.

## Why this exists

- Make it easy for local customers to find products and order online.
- Offer home delivery with online payment or Cash on Delivery.
- Give the shop owner one place to manage the whole online store.
- Reach customers on both web and mobile.

## What customers can do

- Browse products by category, search and sort items.
- Check whether their pincode is serviceable and see the delivery estimate.
- Add items to a cart or wishlist and save delivery addresses.
- Apply coupons and pay online (UPI / card / netbanking) or choose Cash on Delivery.
- View order history, cancel or return items and track shipments.

## What the owner can do

- Manage products, categories, offers and banners.
- View orders and move them through packing, shipping and delivery.
- Create shipments, download labels and track courier updates.
- Record cash collected for Cash on Delivery orders.
- Process cancellations, returns and refunds.
- See sales overview and top-selling products.

## How an order works

1. Customer signs in, adds products to the cart and checks delivery to their pincode.
2. Customer places the order and pays online or picks Cash on Delivery.
3. The shop confirms, packs and ships the order.
4. The customer tracks the shipment until it is delivered.

## Platforms

- **Customer website** — shop from mobile or desktop.
- **Admin dashboard** — run the store, orders and shipping.
- **Android and iOS apps** — the same shopping experience on phones.
- **Shared backend** — one API and database keep everything in sync.

## Technology overview

- Website and admin: Next.js and React.
- Mobile apps: React Native with Expo.
- Backend: Node.js (Express) with MongoDB.

## Project structure

```
Website/
├── backend/    REST API, database models and tests
└── frontend/   Customer storefront + admin dashboard
MobileApp/      Android and iOS app (Expo)
shared/         Shared types and constants used by all clients
DEPLOYMENT.md   Full deployment guide
```

## Getting started

### Requirements

- Node.js 20 or newer
- A MongoDB Atlas cluster or a local replica set
- A Google OAuth web client

### 1. Backend

```bash
cd Website/backend
cp .env.example .env
npm install
npm run seed
npm run dev
```

The API runs at `http://localhost:5000`. Fill the required values in `.env` before
starting — see [DEPLOYMENT.md](DEPLOYMENT.md) for configuration details.

### 2. Website and admin

```bash
cd Website/frontend
cp .env.local.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` for the storefront and `/admin` for the admin dashboard.

### 3. Mobile app

```bash
cd MobileApp
npm install
npx expo start
```

Point the app at the backend URL using `EXPO_PUBLIC_API_URL` (use your computer's LAN
address when testing on a physical phone).

## Testing

```bash
cd Website/backend && npm run test:smoke
cd Website/frontend && npm run typecheck && npm run build
cd MobileApp && npx tsc --noEmit
```

The backend smoke test runs the full catalogue → cart → checkout → admin flow against
an in-memory MongoDB, without needing external services.

## Deployment

Step-by-step instructions for the backend, website, webhooks and mobile builds are in
[DEPLOYMENT.md](DEPLOYMENT.md).

## License

MIT
