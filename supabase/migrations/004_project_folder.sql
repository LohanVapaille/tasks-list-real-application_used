-- LovaTasks : dossiers d'onglets de projets.
-- À exécuter une fois dans Supabase : SQL Editor > New query > Run.
-- Ré-exécutable sans risque.

alter table public.projects
  add column if not exists folder text;

do $$ begin
  alter table public.projects
    add constraint projects_folder_length check (folder is null or char_length(folder) between 1 and 40);
exception when duplicate_object then null; end $$;

grant update (folder) on public.projects to authenticated;
