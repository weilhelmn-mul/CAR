// Parche de DNS para el CLI de Neon mientras dure el incidente de api.neon.tech
// (sin registro A en los resolvers públicos). Ancla el host a las IPs de Cloudflare
// que sirve console.neon.tech, ya que ambos se publican detrás de Cloudflare.
// Uso: NODE_OPTIONS="--require /home/z/my-project/infra/dns-patch.cjs" neon …
const dns = require('dns');
const IP_API = ['104.18.22.51', '104.18.23.51'];
const original = dns.lookup.bind(dns);
dns.lookup = function (hostname, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  if (typeof options === 'number') options = { family: options };
  if (hostname === 'api.neon.tech') {
    if (options && options.all) {
      process.nextTick(callback, null, IP_API.map((address) => ({ address, family: 4 })));
    } else {
      process.nextTick(callback, null, IP_API[0], 4);
    }
    return;
  }
  return original(hostname, options, callback);
};
