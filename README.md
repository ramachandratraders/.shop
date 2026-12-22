# Ramachandra Traders — Shop Platform

**Status: In Development**

Online shopping platform for **Ramachandra Traders**, a tiles, paints, electricals,
sanitary and hardware shop.

## Why this project

- Customers can browse products and order from home instead of visiting the shop for every item.
- The shop owner gets one place to manage products, orders, payments and deliveries.
- The same store works on the web and on Android/iOS phones from one shared backend.

## How it works

- **Customer website:** sign in, browse the catalogue, check delivery to a pincode, add to cart, apply coupons and place an order.
- **Payments:** pay online via UPI, card or netbanking, or choose Cash on Delivery.
- **Admin dashboard:** manage products, categories, offers, orders, shipping and refunds, and view sales.
- **Mobile apps:** the same shopping flow on Android and iOS using a native app.
- **Backend:** one API and MongoDB database keep products, prices, orders and stock in sync across all platforms.

## Order flow

1. Customer signs in and adds products to the cart.
2. Checks delivery pincode and places the order.
3. Pays online or selects Cash on Delivery.
4. Shop confirms, packs and ships the order.
5. Customer tracks the shipment until delivery.

## Tech stack

- Website and admin: Next.js and React.
- Mobile apps: React Native with Expo.
- Backend: Node.js (Express) with MongoDB.
- Shared types and constants keep all clients in sync.

## Project structure

```
Website/
├── backend/    REST API, database models and tests
└── frontend/   Customer storefront + admin dashboard
MobileApp/      Android and iOS app (Expo)
shared/         Shared types and constants
DEPLOYMENT.md   Full deployment guide
```

## Getting started

Requirements: Node.js 20+, a MongoDB Atlas cluster (or local replica set), and a Google OAuth web client.

```bash
# Backend
cd Website/backend
cp .env.example .env      # fill required values
npm install
npm run seed
npm run dev               # http://localhost:5000

# Website + admin
cd Website/frontend
cp .env.local.example .env.local
npm install
npm run dev               # http://localhost:3000, admin at /admin

# Mobile app
cd MobileApp
npm install
npx expo start
```

## Testing

```bash
cd Website/backend && npm run test:smoke
cd Website/frontend && npm run typecheck && npm run build
cd MobileApp && npx tsc --noEmit
```

The smoke test runs the full catalogue → cart → checkout → admin flow against an in-memory MongoDB.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for backend, website, webhook and mobile build instructions.

## License

MIT
