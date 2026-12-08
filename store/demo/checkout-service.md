---
title: Checkout service
description: How an order moves from cart to confirmation.
tags: [payments, architecture]
---

```mermaid title="Order states"
stateDiagram-v2
  [*] --> Cart
  Cart --> Paying: place order
  Paying --> Confirmed: approved
  Paying --> Cart: declined
  Confirmed --> [*]
```

Every request carries an **idempotency key**, so a retry never charges a card twice.

```ts title="checkout.ts"
export async function placeOrder(cart: Cart, key: string) {
  const seen = await orders.findByKey(key);
  if (seen) return seen;
  const payment = await payments.authorise(cart.total, key);
  return orders.create({ cart, payment, key });
}
```

> **Pause and think:** What if the API crashes right after the card is approved?
>
> **Answer:** The retry finds the saved key and returns the same order.
