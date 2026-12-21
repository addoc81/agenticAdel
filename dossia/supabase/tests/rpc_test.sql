-- Import validé tout-ou-rien, et passage d'un appareil d'un compte à l'autre.
\set ON_ERROR_STOP on
\set A '''11111111-1111-1111-1111-111111111111'''
\set B '''22222222-2222-2222-2222-222222222222'''
set role authenticated;

-- 1. Import réussi : dossier, rendez-vous, pièce, tâche et historique créés ensemble.
select set_config('request.jwt.claim.sub', :A, false);
select confirm_import(null, '{
  "newDossier": {"title": "Visa", "type": "autre"}, "dossierId": null,
  "appointment": {"title": "Consulat", "starts_at": "2027-02-10T13:30:00Z", "all_day": false, "location": null, "notes": "", "important": true},
  "pieces": [{"label": "Passeport", "source": "document", "quote": "votre passeport", "status": "a_obtenir"}],
  "tasks": [{"title": "Payer", "due_date": "2027-02-01", "important": true, "priority": 1}]
}'::jsonb);
do $$ begin
  assert (select count(*) from dossiers where title = 'Visa') = 1, 'dossier non créé';
  assert (select count(*) from appointments where title = 'Consulat') = 1, 'rendez-vous non créé';
  assert (select count(*) from tasks where title = 'Payer' and dossier_id is not null) = 1, 'tâche non rattachée';
  assert (select count(*) from dossier_history h join dossiers d on d.id = h.dossier_id where d.title = 'Visa') = 2, 'historique incomplet';
end $$;

-- 2. Échec au milieu (date de tâche invalide) : rien n'est créé.
do $$
declare before_d int := (select count(*) from dossiers); before_a int := (select count(*) from appointments);
begin
  begin
    perform confirm_import(null, '{"newDossier": {"title": "Raté", "type": "autre"}, "dossierId": null,
      "appointment": {"title": "Raté", "starts_at": "2027-02-10T13:30:00Z", "all_day": false, "location": null, "notes": "", "important": false},
      "pieces": [], "tasks": [{"title": "x", "due_date": "15/01", "important": true, "priority": 1}]}'::jsonb);
    raise exception 'import invalide accepté';
  exception when invalid_datetime_format or datetime_field_overflow then null;
  end;
  assert (select count(*) from dossiers) = before_d, 'dossier orphelin laissé';
  assert (select count(*) from appointments) = before_a, 'rendez-vous orphelin laissé';
end $$;

-- 3. Impossible de rattacher un import au dossier d'un autre compte.
select set_config('request.jwt.claim.sub', :B, false);
do $$ begin
  begin
    perform confirm_import(null, '{"dossierId": "aaaaaaaa-0000-0000-0000-000000000001", "newDossier": null, "appointment": null,
      "pieces": [{"label": "x", "source": "manuel", "quote": null, "status": "a_obtenir"}], "tasks": []}'::jsonb);
    raise exception 'B a pu écrire dans le dossier de A';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4. Le téléphone de A passe à B : l'abonnement change de compte, A ne reçoit plus rien dessus.
select claim_push_subscription('https://push.example/1', 'k2', 'a2');
do $$ begin
  assert (select count(*) from push_subscriptions where endpoint = 'https://push.example/1') = 1, 'B ne récupère pas l''appareil';
end $$;
select set_config('request.jwt.claim.sub', :A, false);
do $$ begin
  assert (select count(*) from push_subscriptions where endpoint = 'https://push.example/1') = 0, 'A garde l''appareil de B';
end $$;

select 'RPC OK';
