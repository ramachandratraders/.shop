# Ramachandra Traders - Online Store

**Status: In Development**

An e-commerce platform for Ramachandra Traders, designed to
help customers browse products, place orders and track
deliveries from their phones or computers.

The platform includes a customer website, an admin dashboard
and a mobile application connected to a shared backend.

## Features

### Customer Website

- User authentication
- Product browsing and search
- Shopping cart and wishlist
- Coupon and discount support
- Delivery PIN code verification
- Checkout and order tracking

### Admin Dashboard

- Product and category management
- Order management
- Coupon management
- Shipment management
- Sales analytics

### Mobile Application

- Android and iOS support
- Product browsing
- Shopping cart and checkout
- Address management
- Order history and tracking

## Tech Stack

| Area | Technologies |
| --- | --- |
| Frontend | Next.js, React, TypeScript |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Mobile | React Native, Expo |
| Payments | Razorpay, Cash on Delivery |
| Shipping | Shiprocket, Delhivery |

## Project Structure

    Website/
        frontend/    Customer website and admin dashboard
        backend/     REST APIs and database models

    MobileApp/       Android and iOS application
    shared/          Shared types and utilities
    scripts/         Project scripts

## How It Works

1. Customers sign in and browse products.
2. Selected products are added to the cart.
3. Delivery availability is checked using the PIN code.
4. Customers select an available payment method.
5. The shop processes and dispatches the order.
6. Customers can track their order status.

## Development Status

The platform is currently under development.

Online payments require Razorpay configuration.
Cash on delivery depends on shop settings and delivery
availability.

Live courier services require configured Shiprocket or
Delhivery accounts.

## Development

Developed by [Suryakanta Pradhan](https://github.com/laxtline)
for Ramachandra Traders.
