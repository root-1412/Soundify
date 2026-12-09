import { button, h, toast } from "../dom.js";
import { kindLabel, listProjects, removeProject } from "../projects.js";
import { setTab } from "../router.js";

const KIND_TONE = {
  mixer: "recommended",
  editor: "fastest",
  clean: "best-quality",
  music: "recommended",
};

function relativeTime(value) {
  const stamp = Number(value) || 0;
  if (!stamp) return "Unknown time";
  const seconds = Math.max(0, Math.round((Date.now() - stamp) / 1000));
  if (seconds < 45) return "Just now";
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  try {
    return new Date(stamp).toLocaleString();
  } catch {
    return new Date(stamp).toISOString();
  }
}

function openProject(project, appState) {
  appState.pendingProject = project;
  const studioProject = project.kind === "clean" || project.kind === "music";
  setTab(studioProject ? "studio" : project.kind);
}

function renderRow(project, appState, container) {
  const open = button("Open", "secondary", () => openProject(project, appState));
  const remove = button(
    "Delete",
    "ghost danger-text",
    () => {
      try {
        if (removeProject(project.id)) {
          toast(`Deleted “${project.name}”.`, "info");
          render(container, appState);
        }
      } catch (error) {
        toast(String(error), "error");
      }
    },
  );

  return h(
    "div",
    { class: "project-row" },
    h(
      "div",
      { class: "project-meta" },
      h("strong", { class: "project-name" }, project.name),
      h(
        "span",
        { class: "project-sub" },
        `${kindLabel(project.kind)} · ${relativeTime(project.updated_at)}`,
      ),
    ),
    h(
      "div",
      { class: "project-actions" },
      h("span", { class: `chip ${KIND_TONE[project.kind] ?? ""}` }, kindLabel(project.kind)),
      open,
      remove,
    ),
  );
}

export function render(container, appState) {
  const projects = listProjects();
  const body = projects.length
    ? h(
        "div",
        { class: "project-list" },
        ...projects.map((project) => renderRow(project, appState, container)),
      )
    : h(
        "div",
        { class: "project-empty" },
        h("p", { class: "muted" }, "No saved projects yet."),
        h(
          "p",
          { class: "muted small" },
          "Open the Mixer or Editor, save a session, and it will show up here.",
        ),
        h(
          "div",
          { class: "project-empty-actions" },
          button("Open Mixer", "primary", () => setTab("mixer")),
          button("Open Editor", "secondary", () => setTab("editor")),
        ),
      );

  container.replaceChildren(
    h(
      "section",
      { class: "view-projects" },
      h(
        "header",
        { class: "view-head" },
        h("p", { class: "eyebrow" }, "Saved sessions"),
        h("h2", {}, "Projects"),
        h("p", { class: "muted" }, "Return to a mix, an edit, or a cleaned set of stems."),
      ),
      body,
    ),
  );
}
