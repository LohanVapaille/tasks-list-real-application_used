import { useEffect, useState } from "react";
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useStore } from "../context/contexts";
import { FOLDER_PREFIX, flattenItems, groupProjects } from "../lib/folders";

const COLLAPSED_KEY = "lovatasks:collapsed-folders";

const readCollapsed = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) || "[]"));
  } catch {
    return new Set();
  }
};

const Tab = ({ id, icon, label, color, count, project, active, onChange, onEditProject, dnd }) => (
  <button
    ref={dnd?.setRef}
    role="tab"
    aria-selected={active === id}
    className={`tab${active === id ? " active" : ""}${project?.archived ? " tab--archived" : ""}${dnd?.className ?? ""}`}
    style={color ? { "--tab-color": color } : undefined}
    onClick={() => onChange(id)}
    onDoubleClick={project ? () => onEditProject(project) : undefined}
    title={project ? (dnd ? "Glisser pour réordonner · double-clic pour les réglages" : "Double-clic pour les réglages du projet") : undefined}
    {...dnd?.attributes}
    {...dnd?.listeners}
  >
    <span className="tab-icon" aria-hidden="true">{icon}</span>
    <span className="tab-label">{label}</span>
    {count > 0 && <span className="tab-count">{count}</span>}
    {project && active === id && (
      <span
        className="tab-gear"
        role="button"
        tabIndex={0}
        aria-label={`Réglages de ${project.name}`}
        onClick={(e) => {
          e.stopPropagation();
          onEditProject(project);
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") onEditProject(project);
        }}
      >
        ⚙
      </span>
    )}
  </button>
);

// Élément à la fois source et cible du glisser-déposer (onglet de projet ou en-tête de dossier).
const useSortable = (id, dropSide) => {
  const drag = useDraggable({ id });
  const drop = useDroppable({ id });
  return {
    setRef: (node) => {
      drag.setNodeRef(node);
      drop.setNodeRef(node);
    },
    // On garde le rôle et le focus natifs du bouton (pas d'attributs de rôle ajoutés par dnd-kit).
    attributes: { "aria-roledescription": "élément déplaçable", "aria-describedby": drag.attributes["aria-describedby"] },
    listeners: drag.listeners,
    className: `${drag.isDragging ? " tab--dragging" : ""}${dropSide ? ` tab--drop-${dropSide}` : ""}`,
  };
};

const SortableTab = ({ project, dropSide, ...props }) => {
  const dnd = useSortable(project.id, dropSide);
  return <Tab {...props} id={project.id} icon={project.icon} label={project.name} color={project.color} project={project} dnd={dnd} />;
};

const FolderButton = ({ folder, open, onToggle, count, activeChild, setRef, dndClass, dndProps }) => (
  <button
    ref={setRef}
    className={`tab tab-folder-head${activeChild && !open ? " active" : ""}${dndClass}`}
    style={activeChild?.color ? { "--tab-color": activeChild.color } : undefined}
    aria-expanded={open}
    onClick={onToggle}
    title={`${open ? "Replier" : "Déplier"} le dossier · glisser pour le déplacer`}
    {...dndProps}
  >
    <span className="tab-icon" aria-hidden="true">{open ? "📂" : "📁"}</span>
    <span className="tab-label">{folder.name}</span>
    {!open && activeChild && (
      <span className="tab-folder-current">
        › {activeChild.icon} {activeChild.name}
      </span>
    )}
    {!open && count > 0 && <span className="tab-count">{count}</span>}
    <span className="tab-folder-caret" aria-hidden="true">{open ? "◂" : "▸"}</span>
  </button>
);

const FolderTab = ({ dropSide, ...props }) => {
  const dnd = useSortable(FOLDER_PREFIX + props.folder.name, dropSide);
  return <FolderButton {...props} setRef={dnd.setRef} dndClass={dnd.className} dndProps={{ ...dnd.attributes, ...dnd.listeners }} />;
};

const ProjectTabs = ({ active, onChange, onNewProject, onEditProject, counts }) => {
  const { projects, reorderProjects } = useStore();
  const visible = projects.filter((p) => !p.archived);
  const archived = projects.filter((p) => p.archived);
  const items = groupProjects(visible);
  // Projet archivé ouvert depuis le menu : on l'affiche en onglet pour garder l'accès aux réglages.
  const openArchived = archived.find((p) => p.id === active);

  const [collapsed, setCollapsed] = useState(readCollapsed);
  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed]));
    } catch {
      // stockage indisponible
    }
  }, [collapsed]);
  const toggleFolder = (name) =>
    setCollapsed((cur) => {
      const next = new Set(cur);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const [drag, setDrag] = useState(null); // { id, overId }

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  // ── Glisser-déposer ───────────────────────────────────────
  // Deux niveaux : les éléments de premier niveau (projets seuls et dossiers) et les projets d'un dossier.
  const topKey = (it) => (it.type === "folder" ? FOLDER_PREFIX + it.name : it.project.id);
  const topKeys = items.map(topKey);
  const folderOf = new Map(items.filter((it) => it.type === "folder").flatMap((f) => f.projects.map((p) => [p.id, f])));

  // Où va l'élément glissé ? → { list, from, to, target } ou null si le déplacement n'a pas de sens.
  const resolve = (activeId, overId) => {
    if (!overId || activeId === overId) return null;
    const activeFolder = folderOf.get(activeId);
    if (activeFolder) {
      // Projet d'un dossier : il se réordonne seulement avec ses voisins de dossier.
      const keys = activeFolder.projects.map((p) => p.id);
      const to = keys.indexOf(overId);
      return to < 0 ? null : { list: activeFolder.name, from: keys.indexOf(activeId), to, target: overId };
    }
    // Élément de premier niveau : déposé sur un projet de dossier, il vise le dossier entier.
    const overFolder = folderOf.get(overId);
    const target = overFolder ? FOLDER_PREFIX + overFolder.name : overId;
    const from = topKeys.indexOf(activeId);
    const to = topKeys.indexOf(target);
    if (from < 0 || to < 0 || from === to) return null;
    return { list: null, from, to, target };
  };

  const move = drag && resolve(drag.id, drag.overId);
  const sideFor = (key) => (move?.target === key ? (move.from > move.to ? "before" : "after") : null);

  const handleDragEnd = ({ active: a, over }) => {
    setDrag(null);
    const m = resolve(a.id, over?.id);
    if (!m) return;
    const shift = (arr) => {
      const next = [...arr];
      next.splice(m.to, 0, next.splice(m.from, 1)[0]);
      return next;
    };
    const nextItems = m.list
      ? items.map((it) => (it.type === "folder" && it.name === m.list ? { ...it, projects: shift(it.projects) } : it))
      : shift(items);
    // Les projets archivés gardent leur place relative, après les projets actifs.
    reorderProjects([...flattenItems(nextItems).map((p) => p.id), ...archived.map((p) => p.id)]);
  };

  const common = { active, onChange, onEditProject };

  return (
    <nav className="tabs" role="tablist" aria-label="Projets">
      <Tab {...common} id="all" icon="🗂️" label="Toutes les tâches" count={counts.all} />
      <Tab {...common} id="inbox" icon="📥" label="Sans projet" count={counts.inbox} />
      <span className="tabs-sep" aria-hidden="true" />
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={({ active: a }) => setDrag({ id: a.id, overId: null })}
        onDragOver={({ over }) => setDrag((d) => d && { ...d, overId: over?.id ?? null })}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setDrag(null)}
      >
        {items.map((it) => {
          if (it.type === "project") {
            return <SortableTab {...common} key={it.project.id} project={it.project} count={counts[it.project.id]} dropSide={sideFor(it.project.id)} />;
          }
          const open = !collapsed.has(it.name);
          const activeChild = it.projects.find((p) => p.id === active);
          const count = it.projects.reduce((n, p) => n + (counts[p.id] ?? 0), 0);
          return (
            <span key={FOLDER_PREFIX + it.name} className={`tab-folder${open ? " open" : ""}`} role="group" aria-label={`Dossier ${it.name}`}>
              <FolderTab
                folder={it}
                open={open}
                onToggle={() => toggleFolder(it.name)}
                count={count}
                activeChild={activeChild}
                dropSide={sideFor(FOLDER_PREFIX + it.name)}
              />
              {open &&
                it.projects.map((p) => (
                  <SortableTab {...common} key={p.id} project={p} count={counts[p.id]} dropSide={sideFor(p.id)} />
                ))}
            </span>
          );
        })}
      </DndContext>
      {openArchived && (
        <Tab
          {...common}
          id={openArchived.id}
          icon="⏸"
          label={openArchived.name}
          color={openArchived.color}
          count={counts[openArchived.id]}
          project={openArchived}
        />
      )}
      <button className="tab tab-new" onClick={onNewProject} title="Nouveau projet">
        <span aria-hidden="true">＋</span> <span className="tab-label">Projet</span>
      </button>
      {archived.length > 0 && (
        <select
          className="tab-archived"
          value=""
          onChange={(e) => e.target.value && onChange(e.target.value)}
          aria-label="Projets archivés"
        >
          <option value="">⏸ En pause / archivés ({archived.length})</option>
          {archived.map((p) => (
            <option key={p.id} value={p.id}>
              {p.icon} {p.name}
            </option>
          ))}
        </select>
      )}
    </nav>
  );
};

export default ProjectTabs;
