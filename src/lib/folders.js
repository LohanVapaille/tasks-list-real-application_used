// Regroupement des projets en dossiers d'onglets.
// Un dossier n'existe que par le champ `folder` de ses projets : il apparaît à la place
// de son premier projet (ordre des positions) et disparaît quand il est vide.

export const FOLDER_PREFIX = "folder:";

export const cleanFolder = (name) => {
  const v = (name ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  return v || null;
};

/** Projets (déjà triés) → éléments de premier niveau : { type: "project", project } | { type: "folder", name, projects } */
export const groupProjects = (projects) => {
  const items = [];
  const folders = new Map();
  for (const project of projects) {
    const name = cleanFolder(project.folder);
    if (!name) {
      items.push({ type: "project", project });
    } else if (folders.has(name)) {
      folders.get(name).projects.push(project);
    } else {
      const folder = { type: "folder", name, projects: [project] };
      folders.set(name, folder);
      items.push(folder);
    }
  }
  return items;
};

/** Ordre d'affichage à plat (dossiers dépliés). */
export const flattenItems = (items) => items.flatMap((it) => (it.type === "folder" ? it.projects : [it.project]));

export const folderNames = (projects) => [...new Set(projects.map((p) => cleanFolder(p.folder)).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
