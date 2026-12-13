-- Último statusCode CloudPRNT que mandó la impresora en el poll ("200 OK",
-- "410 Out of paper", "420 Cover open"…; ya decodificado de la URL). Con esto el
-- Counter avisa "sin papel" / "tapa abierta" sin tener que decodificar el ASB.
-- Códigos: Star CloudPRNT Protocol Guide → Printer Status Codes (2xx online,
-- 211 poco papel, 4xx error de impresora: 410 sin papel, 42x tapa abierta).
alter table public.printers add column if not exists last_status_code text;
