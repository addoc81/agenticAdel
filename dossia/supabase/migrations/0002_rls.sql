-- Dossia : chaque compte ne voit et ne modifie que ses propres données.

do $$
declare t text;
begin
  foreach t in array array['settings','dossiers','appointments','tasks','pieces','dossier_history','documents','push_subscriptions','sent_notifications'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy own_rows on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;

-- Fichiers : bucket privé "documents", chemin "{user_id}/...". (Ignoré hors Supabase.)
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('documents', 'documents', false) on conflict (id) do nothing;
    execute $p$create policy documents_own on storage.objects for all to authenticated
      using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text)
      with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  end if;
end $$;
