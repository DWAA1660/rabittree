const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`RabbitTree requires Node.js 22.13 or newer; this machine runs ${process.versions.node}. Update the Node.js runtime or Pterodactyl egg first.`);
  process.exit(1);
}
