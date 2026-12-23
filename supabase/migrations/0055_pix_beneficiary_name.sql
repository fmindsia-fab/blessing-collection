-- Nome do beneficiário da chave Pix (aparece na imagem do pedido). Fica em `store_private`,
-- junto da chave, com a mesma RLS (só a dona; ver 0037). Idempotente.

alter table store_private
  add column if not exists pix_beneficiary_name text
    check (pix_beneficiary_name is null or char_length(pix_beneficiary_name) <= 80);
