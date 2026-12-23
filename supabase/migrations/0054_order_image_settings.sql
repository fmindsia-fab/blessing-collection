-- Personalização da imagem do pedido (resumo para enviar à cliente), por loja.
--
-- Cada loja escolhe se mostra a mensagem de agradecimento e o versículo, os textos, a assinatura,
-- as cores e se mostra os dados de pagamento. Nada disso é sensível, mas é configuração da dona:
-- mesma regra da `store_private` (RLS só para a dona; o admin da plataforma só lê, para suporte).
-- Sem policy para anon. Sem linha = padrões do código (cores da marca da loja, sem versículo).
--
-- Idempotente.

create table if not exists store_order_image_settings (
  store_id uuid primary key references stores(id) on delete cascade,
  show_thanks boolean not null default true,
  thanks_message text check (thanks_message is null or char_length(thanks_message) <= 400),
  show_verse boolean not null default false,
  verse_text text check (verse_text is null or char_length(verse_text) <= 300),
  verse_reference text check (verse_reference is null or char_length(verse_reference) <= 60),
  signature text check (signature is null or char_length(signature) <= 80),
  color_background text check (color_background is null or color_background ~ '^#[0-9a-fA-F]{6}$'),
  color_primary text check (color_primary is null or color_primary ~ '^#[0-9a-fA-F]{6}$'),
  color_details text check (color_details is null or color_details ~ '^#[0-9a-fA-F]{6}$'),
  show_payment boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_store_order_image_settings_updated_at on store_order_image_settings;
create trigger trg_store_order_image_settings_updated_at before update on store_order_image_settings
  for each row execute function set_updated_at();

alter table store_order_image_settings enable row level security;

drop policy if exists "store_order_image_settings_owner_all" on store_order_image_settings;
create policy "store_order_image_settings_owner_all" on store_order_image_settings for all
  using (exists (
    select 1 from stores s
    where s.id = store_order_image_settings.store_id and s.owner_user_id = (select auth.uid())))
  with check (exists (
    select 1 from stores s
    where s.id = store_order_image_settings.store_id and s.owner_user_id = (select auth.uid())));

drop policy if exists "store_order_image_settings_platform_admin_read" on store_order_image_settings;
create policy "store_order_image_settings_platform_admin_read" on store_order_image_settings for select
  using (is_platform_admin());
