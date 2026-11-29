// Featured agent install assets. A clean install (or a database without them) receives the validated
// public template specs from assets/featured-agents.json. Never overwrites a newer or user-edited version,
// never touches contributor profiles, answers, credentials, orders or earnings.
import fs from 'node:fs';
import crypto from 'node:crypto';

export const specHash = spec => {
  const {assetHash, evaluation, evaluationHistory, status, publishedAt, ...content} = spec;
  return crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 16);
};

export function installFeatured(store, file) {
  if (!file || !fs.existsSync(file)) return [];
  const asset = JSON.parse(fs.readFileSync(file, 'utf8'));
  const changes = [];
  store.tx(db => {
    for (const fa of asset.agents || []) {
      if (!db.users.some(u => u.id === fa.expertId)) continue; // public template accounts come from the seed
      const spec = structuredClone(fa.spec);
      const a = db.agents.find(x => x.id === fa.id);
      if (!a) {
        db.agents.push({id: fa.id, expertId: fa.expertId, name: spec.name, versions: [spec], publishedVersion: spec.version, draftVersion: null, createdAt: spec.compiledAt});
        changes.push(`${fa.id} v${spec.version} installed`); continue;
      }
      if (a.versions.some(v => v.assetHash === spec.assetHash)) continue; // already present
      const maxV = Math.max(...a.versions.map(v => v.version));
      const templateOnly = a.versions.every(v => v.assetHash || /^seed/.test(v.compiledBy || '') || v.templateImport);
      if (maxV >= spec.version || !templateOnly || a.draftVersion) continue; // keep the owner's newer or edited work
      const prev = a.versions.find(v => v.version === a.publishedVersion); if (prev) prev.status = 'superseded';
      a.versions.push(spec); a.publishedVersion = spec.version; a.name = spec.name;
      changes.push(`${fa.id} upgraded to v${spec.version}`);
    }
  });
  return changes;
}
