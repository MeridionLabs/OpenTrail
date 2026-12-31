const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const NODE_X = 30;
const TEXT_X = 68;
const BRANCH_X = 410;
const TOP_PADDING = 36;
const ROW_HEIGHT = 76;
const MIN_GRAPH_WIDTH = 600;

function createSvgElement(name, attributes = {}, textContent) {
  const element = document.createElementNS(SVG_NAMESPACE, name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }
  if (textContent !== undefined) {
    element.textContent = textContent;
  }
  return element;
}

function getCommitEntries(state) {
  const commits =
    state?.commits && typeof state.commits === "object" && !Array.isArray(state.commits)
      ? state.commits
      : {};
  return Object.entries(commits)
    .filter(([, commit]) => commit && typeof commit === "object" && !Array.isArray(commit))
    .map(([id, commit]) => ({
      id,
      message: typeof commit.message === "string" ? commit.message : "",
      parents: Array.isArray(commit.parents)
        ? commit.parents.filter((parent) => typeof parent === "string")
        : []
    }));
}

function orderCommits(entries) {
  const commits = new Map(entries.map((commit) => [commit.id, commit]));
  const ordered = [];
  const visiting = new Set();
  const visited = new Set();

  function visit(id) {
    if (visited.has(id) || visiting.has(id)) return;
    visiting.add(id);
    const parents = [...new Set(commits.get(id).parents)]
      .filter((parent) => commits.has(parent))
      .sort();
    for (const parent of parents) visit(parent);
    visiting.delete(id);
    visited.add(id);
    ordered.push(commits.get(id));
  }

  for (const id of [...commits.keys()].sort()) {
    visit(id);
  }
  return ordered;
}

function getBranches(state) {
  const branches =
    state?.branches && typeof state.branches === "object" && !Array.isArray(state.branches)
      ? state.branches
      : {};
  return Object.entries(branches).sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0
  );
}

function getBadgeWidth(label) {
  return Math.max(42, label.length * 7.5 + 18);
}

function describeHead(head) {
  if (head?.type === "detached") {
    return `HEAD is detached at ${head.commitId || "an unknown commit"}.`;
  }
  if (head?.type === "branch") {
    return `HEAD is attached to branch ${head.ref || "unknown"}.`;
  }
  return "HEAD state is unavailable.";
}

function describeCommit(commit, branches, head, headCommitId) {
  const parentText = commit.parents.length ? commit.parents.join(", ") : "none";
  const branchNames = branches
    .filter(([, commitId]) => commitId === commit.id)
    .map(([name]) => name);
  const labels = [];
  if (branchNames.length) labels.push(`branches: ${branchNames.join(", ")}`);
  if (headCommitId === commit.id) {
    labels.push(head?.type === "detached" ? "detached HEAD" : "HEAD");
  }
  const suffix = labels.length ? `; ${labels.join("; ")}` : "";
  return `${commit.id}: ${commit.message || "(no message)"}; parents: ${parentText}${suffix}.`;
}

function appendBadge(svg, label, x, y, className) {
  const width = getBadgeWidth(label);
  const group = createSvgElement("g", { class: `commit-graph__badge ${className}` });
  group.append(
    createSvgElement("rect", {
      x,
      y: y - 15,
      width,
      height: 22,
      rx: 6
    }),
    createSvgElement(
      "text",
      {
        x: x + 9,
        y: y + 1,
        class: "commit-graph__badge-label"
      },
      label
    )
  );
  svg.append(group);
  return width;
}

function buildAccessibleDescription(commits, branches, head, headCommitId) {
  const commitDescriptions = commits.map((commit) =>
    describeCommit(commit, branches, head, headCommitId)
  );
  const branchDescriptions = branches.map(([name, commitId]) =>
    `${name} points to ${commitId || "no commit"}.`
  );
  return [
    `Commit graph with ${commits.length} commits.`,
    ...commitDescriptions,
    ...branchDescriptions,
    describeHead(head)
  ].join(" ");
}

export function createCommitGraph(state) {
  const figure = document.createElement("figure");
  figure.className = "commit-graph";
  const caption = document.createElement("figcaption");
  caption.className = "commit-graph__caption";
  caption.textContent = "Commit graph";
  figure.append(caption);

  const commits = orderCommits(getCommitEntries(state));
  const branches = getBranches(state);
  const head = state?.head;
  const headCommitId =
    head?.type === "detached" ? head.commitId : head?.type === "branch" ? state?.branches?.[head.ref] : null;

  if (commits.length === 0) {
    const placeholder = document.createElement("p");
    placeholder.className = "commit-graph__placeholder";
    placeholder.setAttribute("role", "status");
    placeholder.textContent = state?.initialized
      ? `No commits yet. ${describeHead(head)}`
      : `No commits yet. Initialize a repository to see its commit graph. ${describeHead(head)}`;
    figure.append(placeholder);
    return figure;
  }

  const entryById = new Map(commits.map((commit) => [commit.id, commit]));
  const rowById = new Map(commits.map((commit, index) => [commit.id, index]));
  const branchesByCommit = new Map();
  for (const [name, commitId] of branches) {
    if (!entryById.has(commitId)) continue;
    if (!branchesByCommit.has(commitId)) branchesByCommit.set(commitId, []);
    branchesByCommit.get(commitId).push(name);
  }

  const graphHeight = TOP_PADDING * 2 + commits.length * ROW_HEIGHT;
  const longestBadgeRow = Math.max(
    0,
    ...commits.map((commit) => {
      const branchWidth = (branchesByCommit.get(commit.id) || []).reduce(
        (total, name) => total + getBadgeWidth(name) + 8,
        0
      );
      const headLabel = head?.type === "detached" ? "HEAD detached" : "HEAD";
      const headWidth = headCommitId === commit.id ? getBadgeWidth(headLabel) : 0;
      return branchWidth + headWidth;
    })
  );
  const graphWidth = Math.max(MIN_GRAPH_WIDTH, BRANCH_X + longestBadgeRow + 24);

  const viewport = document.createElement("div");
  viewport.className = "commit-graph__viewport";
  viewport.setAttribute("role", "region");
  viewport.setAttribute("aria-label", "Scrollable commit graph visualization");
  viewport.tabIndex = 0;

  const svg = createSvgElement("svg", {
    class: "commit-graph__svg",
    viewBox: `0 0 ${graphWidth} ${graphHeight}`,
    width: graphWidth,
    height: graphHeight,
    role: "img",
    "aria-label": buildAccessibleDescription(commits, branches, head, headCommitId),
    preserveAspectRatio: "xMinYMin meet"
  });
  const title = createSvgElement("title", {}, "Repository commit graph");
  svg.append(title);

  for (const [index, commit] of commits.entries()) {
    const childY = TOP_PADDING + index * ROW_HEIGHT;
    for (const [edgeIndex, parent] of commit.parents.entries()) {
      const parentRow = rowById.get(parent);
      if (parentRow === undefined) continue;
      const parentY = TOP_PADDING + parentRow * ROW_HEIGHT;
      const laneX = NODE_X + 18 + edgeIndex * 10;
      svg.append(
        createSvgElement("path", {
          class: "commit-graph__edge",
          d: `M ${NODE_X} ${childY} C ${laneX} ${childY}, ${laneX} ${parentY}, ${NODE_X} ${parentY}`,
          "data-commit-id": commit.id,
          "data-parent-id": parent
        })
      );
    }
  }

  for (const [index, commit] of commits.entries()) {
    const y = TOP_PADDING + index * ROW_HEIGHT;
    const node = createSvgElement("g", {
      class: "commit-graph__node",
      "data-commit-id": commit.id
    });
    node.append(
      createSvgElement("circle", {
        class: "commit-graph__node-dot",
        cx: NODE_X,
        cy: y,
        r: 10
      }),
      createSvgElement(
        "text",
        { class: "commit-graph__id", x: TEXT_X, y: y - 3 },
        commit.id
      ),
      createSvgElement(
        "text",
        { class: "commit-graph__message", x: TEXT_X, y: y + 17 },
        commit.message.length > 42 ? `${commit.message.slice(0, 39)}...` : commit.message || "(no message)"
      )
    );

    let badgeX = BRANCH_X;
    for (const name of branchesByCommit.get(commit.id) || []) {
      badgeX += appendBadge(svg, name, badgeX, y, "commit-graph__branch-badge") + 8;
    }
    if (headCommitId === commit.id) {
      appendBadge(
        svg,
        head?.type === "detached" ? "HEAD detached" : "HEAD",
        badgeX,
        y,
        "commit-graph__head-badge"
      );
    }

    svg.append(node);
  }

  viewport.append(svg);
  figure.append(viewport);

  const headSummary = document.createElement("p");
  headSummary.className = "commit-graph__head-summary";
  headSummary.textContent = describeHead(head);
  figure.append(headSummary);

  const details = document.createElement("details");
  details.className = "commit-graph__details";
  const summary = document.createElement("summary");
  summary.textContent = "Read commit graph as a list";
  const list = document.createElement("ol");
  list.className = "commit-graph__summary-list";
  for (const commit of commits) {
    const item = document.createElement("li");
    item.textContent = describeCommit(commit, branches, head, headCommitId);
    list.append(item);
  }
  details.append(summary, list);
  figure.append(details);

  return figure;
}
