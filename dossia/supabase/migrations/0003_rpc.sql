-- Dossia : opérations qui doivent réussir ou échouer d'un seul bloc.

-- Import validé : dossier, rendez-vous, pièces, tâches, document et historique dans une seule transaction.
-- Exécutée avec les droits de l'utilisateur (RLS appliquée).
create or replace function confirm_import(p_document_id uuid, p_plan jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_dossier uuid := nullif(p_plan->>'dossierId', '')::uuid;
  v_appt uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  if v_dossier is not null and not exists (select 1 from dossiers where id = v_dossier) then
    raise exception 'Dossier introuvable.' using errcode = '42501';
  end if;

  if jsonb_typeof(p_plan->'newDossier') = 'object' then
    insert into dossiers (title, type) values (p_plan->'newDossier'->>'title', coalesce(p_plan->'newDossier'->>'type', 'autre'))
      returning id into v_dossier;
    insert into dossier_history (dossier_id, kind, detail) values (v_dossier, 'creation', 'Dossier créé depuis un document');
  end if;

  if jsonb_typeof(p_plan->'appointment') = 'object' then
    insert into appointments (title, starts_at, all_day, location, notes, important, dossier_id)
      select x.title, x.starts_at, coalesce(x.all_day, false), x.location, x.notes, coalesce(x.important, false), v_dossier
      from jsonb_to_record(p_plan->'appointment') as x(title text, starts_at timestamptz, all_day boolean, location text, notes text, important boolean)
      returning id into v_appt;
  end if;

  if v_dossier is not null then
    insert into pieces (dossier_id, label, source, quote, status, appointment_id)
      select v_dossier, x.label, x.source, x.quote, coalesce(x.status, 'a_obtenir'), v_appt
      from jsonb_to_recordset(coalesce(p_plan->'pieces', '[]')) as x(label text, source text, quote text, status text);
  end if;

  insert into tasks (title, due_date, important, priority, dossier_id, appointment_id)
    select x.title, x.due_date, coalesce(x.important, false), coalesce(x.priority, 2), v_dossier, v_appt
    from jsonb_to_recordset(coalesce(p_plan->'tasks', '[]')) as x(title text, due_date date, important boolean, priority smallint);

  if p_document_id is not null then
    update documents set dossier_id = v_dossier, appointment_id = v_appt where id = p_document_id;
  end if;
  if v_dossier is not null then
    insert into dossier_history (dossier_id, kind, detail) values (v_dossier, 'document', 'Document importé et validé');
  end if;

  return jsonb_build_object('dossierId', v_dossier, 'appointmentId', v_appt);
end $$;

revoke all on function confirm_import(uuid, jsonb) from public;
grant execute on function confirm_import(uuid, jsonb) to authenticated;

-- Notifications : un appareil (endpoint) n'appartient qu'à un compte à la fois.
-- Quand un autre compte l'active, il lui est transféré : l'ancien compte n'y envoie plus rien.
-- "security definer" pour pouvoir retirer la ligne de l'ancien compte ; le propriétaire de la table
-- ne doit donc pas être soumis à la RLS forcée sur cette seule table.
alter table push_subscriptions no force row level security;

create or replace function claim_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '42501'; end if;
  if p_endpoint is null or p_endpoint not like 'https://%' then raise exception 'Abonnement invalide.' using errcode = '22023'; end if;
  delete from push_subscriptions where endpoint = p_endpoint;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth);
end $$;

revoke all on function claim_push_subscription(text, text, text) from public;
grant execute on function claim_push_subscription(text, text, text) to authenticated;
