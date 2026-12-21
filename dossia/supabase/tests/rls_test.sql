-- Vérifie qu'un compte ne voit ni ne modifie jamais les données d'un autre.
\set ON_ERROR_STOP on
\set A '''11111111-1111-1111-1111-111111111111'''
\set B '''22222222-2222-2222-2222-222222222222'''
insert into auth.users values (:A), (:B);

set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
insert into settings (timezone) values ('America/Martinique');
insert into dossiers (id, title, type, stage, space) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Titre de séjour', 'titre_sejour', 'preparation', 'perso');
insert into appointments (id, title, starts_at, space, dossier_id) values ('aaaaaaaa-0000-0000-0000-000000000002', 'Préfecture', now(), 'perso', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into tasks (title, priority, status, space) values ('Photos', 1, 'a_faire', 'perso');
insert into pieces (dossier_id, label, status, source) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Passeport', 'a_obtenir', 'document');
insert into dossier_history (dossier_id, kind, detail) values ('aaaaaaaa-0000-0000-0000-000000000001', 'creation', 'Créé');
insert into documents (storage_path, file_name, mime_type, size_bytes) values ('x/y.pdf', 'y.pdf', 'application/pdf', 10);
insert into push_subscriptions (endpoint, p256dh, auth) values ('https://push.example/1', 'k', 'a');
insert into sent_notifications (key) values ('digest:2027-02-10');

do $$
declare t text; n int;
begin
  foreach t in array array['settings','dossiers','appointments','tasks','pieces','dossier_history','documents','push_subscriptions','sent_notifications'] loop
    execute format('select count(*) from %I', t) into n;
    assert n = 1, format('A devrait voir 1 ligne dans %s, voit %s', t, n);
  end loop;
end $$;

select set_config('request.jwt.claim.sub', :B, false);
do $$
declare t text; n int;
begin
  foreach t in array array['settings','dossiers','appointments','tasks','pieces','dossier_history','documents','push_subscriptions','sent_notifications'] loop
    execute format('select count(*) from %I', t) into n;
    assert n = 0, format('B ne devrait rien voir dans %s, voit %s', t, n);
    execute format('update %I set user_id = user_id', t);
    get diagnostics n = row_count;
    assert n = 0, format('B a pu modifier %s', t);
    execute format('delete from %I', t);
    get diagnostics n = row_count;
    assert n = 0, format('B a pu supprimer dans %s', t);
  end loop;
end $$;

do $$ begin
  begin
    insert into tasks (user_id, title, priority, status, space) values ('11111111-1111-1111-1111-111111111111', 'intrusion', 1, 'a_faire', 'perso');
    raise exception 'B a pu écrire au nom de A';
  exception when insufficient_privilege then null; -- refus attendu (RLS)
  end;
end $$;

select 'RLS OK';
