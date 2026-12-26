// Turn one of this app's own drawings (constant markup, never anything a player sent) into a node.
export function artNode(markup, cls) {
  const holder = document.createElement("template");
  holder.innerHTML = markup;
  const node = holder.content.firstElementChild;
  if (cls) node.setAttribute("class", cls);
  return node;
}
