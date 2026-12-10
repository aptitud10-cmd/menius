---
description: Auditoría de seguridad completa del proyecto (usa el subagente security-reviewer).
---

Usá el subagente `security-reviewer` para auditar el repo completo. Pedile que cubra:

- Secretos: keys hardcodeadas, `.env*` commiteados, `NEXT_PUBLIC_` con valores sensibles. **Ojo: el repo es público en GitHub.**
- Multi-tenant / RLS (igual que `/revisar-rls` pero en todo `src/app/api`)
- Pagos: firma de webhooks Stripe/MercadoPago/Wompi, idempotencia (`processed_webhook_events`), montos calculados en servidor (nunca confiar en precios del cliente)
- `/api/orders`: Idempotency-Key, validación de modifiers (FK), rate limiting (Upstash)
- Endpoints públicos (`v1`, `public`, `driver`, `cloudprnt`, `devices`): auth, rate limit, qué datos exponen
- Inputs sin validar, XSS en contenido de restaurante (descripciones, nombres), SSRF en fetch de URLs
- Headers de seguridad en `next.config.js`

Resultado: lista priorizada (crítico → bajo) con archivo:línea y fix concreto. No modifiques nada todavía.
