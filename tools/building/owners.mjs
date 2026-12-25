/** Which file every mesh goes to: that of its room, of its robot, or `sign`. A mesh of several rooms would need a file of its own. */
export function owners(meta) {
  const owner = [];
  const give = (mesh, name) => {
    if (owner[mesh] && owner[mesh] !== name) throw new Error(`Mesh ${mesh}: ${owner[mesh]} and ${name}`);
    owner[mesh] = name;
  };
  give(meta.sign.mesh, 'sign');
  for (const [name, { mesh }] of Object.entries(meta.robots)) give(mesh, name);
  for (const [name, { parts, nodes }] of Object.entries(meta.rooms)) {
    for (const mesh of parts) give(mesh, name);
    for (const { mesh } of Object.values(nodes)) give(mesh, name);
  }
  return owner;
}
