async page => {
  const origin = new URL(page.url()).origin;
  await page.goto(origin + '/?map=city&measure=1');
  return await page.evaluate(async () => {
    const { qiantanComplexPrisms, qiantanLandmarks, qiantanObstacleHeights } = await import('/src/shanghai-qiantan.ts');
    const { BuildingObstacles } = await import('/src/obstacle-contact.ts');
    const { containsPoint } = await import('/src/point-in-polygon.ts');
    const tiles = {};
    for (const id of ['-2_9', '-3_9']) {
      const response = await fetch('/maps/shanghai-city-v2/' + id + '.tile');
      tiles[id] = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
    }
    const keys = ['qiantan-31-theatre', 'qiantan-31-retail', 'qiantan-shun-tak'];
    const [theatreTile, tile] = Object.entries(tiles).find(([, data]) => data.landmarks[keys[0]]);
    const index = await (await fetch('/maps/shanghai-city-v2/index.json')).json();
    const tileSize = index.tileMetres;
    const [theatreAnchor, theatre] = [tile.landmarks[keys[0]], tile.landmarkFootprints[keys[0]]];
    const [ox, oz] = theatreTile.split('_').map(Number);
    const rotate = ([x, z], yaw) => [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];
    function toTheatre(location, footprint, owningTile, point) {
      const [tx, tz] = owningTile.split('_').map(Number);
      const [x, z] = rotate(point, footprint.yaw);
      return rotate([x + location[0] - theatreAnchor[0] + (tx - ox) * tileSize,
        z + location[1] - theatreAnchor[1] + (tz - oz) * tileSize], -theatre.yaw);
    }
    const parts = Object.fromEntries(keys.map(id => {
      const [owningTile, data] = Object.entries(tiles).find(([, t]) => t.landmarkFootprints?.[id]);
      const fp = data.landmarkFootprints[id];
      const properties = qiantanComplexPrisms(id, fp)
        ?? [{ rings: fp.rings, base: 0, roof: qiantanObstacleHeights[id] }];
      const prisms = properties.map(p => ({
        ...p, rings: p.rings.map(ring => ring.map(point => toTheatre(data.landmarks[id], fp, owningTile, point))),
      }));
      const model = qiantanLandmarks[id](fp);
      let meshCount = 0, triangleCount = 0, glassMeshes = 0;
      model.traverse(object => {
        if (!object.geometry) return;
        meshCount++;
        triangleCount += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3;
        if (object.material.transparent) glassMeshes++;
        object.geometry.dispose();
        object.material.dispose();
      });
      return [id, { prisms, meshCount, triangleCount, glassMeshes }];
    }));
    const [theatrePart, retail, office] = keys.map(id => parts[id]);
    const test = new BuildingObstacles();
    test.add(keys.flatMap(id => parts[id].prisms), 0, 0);
    const passages = [];
    for (const [label, x, z, base, roof] of [
      ['信德中心至北商业楼', -97.0, -132.35, 4.83, 18.01],
      ['北商业楼至剧场', -64.1, -116.0, 4.89, 6.96],
      ['剧场至酒店', -46.75, -55.6, 4.89, 6.96],
      ['信德中心沿楼步道', -87.0, -71.0, 4.89, 6.96],
    ]) {
      const below = test.sweep([x, 0.7, z], [x, 3.7, z], 0.05);
      const at = test.sweep([x, 0.7, z], [x, roof + 0.1, z], 0);
      const above = test.sweep([x, roof + 0.3, z], [x, roof + 1.5, z], 0.05);
      const hitHeight = at === undefined ? null : 0.7 + at * (roof - 0.6);
      passages.push({ label, x, z, below: below ?? null, hitHeight, above: above ?? null, expected: base });
    }
    const northBridge = theatrePart.prisms.find(p => p.roof > 18 && p.roof < 19);
    const [promenade, officeDeck] = theatrePart.prisms.filter(p => p.roof > 6.9 && p.roof < 7);
    const contains = (prisms, x, z) => prisms.some(({ rings }) => containsPoint(rings, x, z));
    const contacts = [
      ['北侧高架连廊接信德中心', northBridge, office.prisms, -110.5, -130.2],
      ['北侧高架连廊接北商业楼', northBridge, retail.prisms, -81.6, -138.7],
      ['二层露天连桥接北商业楼', promenade, retail.prisms, -71.8, -128.6],
      ['二层步道接酒店裙房', promenade, theatrePart.prisms.filter(p => p.roof === 12.4), -19.8, -37.7],
      ['沿楼步道接信德裙房', officeDeck, theatrePart.prisms.filter(p => p.roof === 16.7), -97.9, -122.8],
    ].map(([label, bridge, building, x, z]) => ({ label, bridge: contains([bridge], x, z), building: contains(building, x, z) }));
    const piers = theatrePart.prisms.filter(p => p.roof > 5.19 && p.roof < 5.21).map(p => {
      const ring = p.rings[0];
      const x = (ring[0][0] + ring[2][0]) / 2, z = (ring[0][1] + ring[2][1]) / 2;
      return { x, z, supportsDeck: contains([northBridge, promenade, officeDeck], x, z) };
    });
    if (passages.some(({ below, above, hitHeight, expected }) =>
      below !== null || above !== null || hitHeight === null || Math.abs(hitHeight - expected) > 0.02) ||
      contacts.some(({ bridge, building }) => !bridge || !building) || piers.some(({ supportsDeck }) => !supportsDeck)) {
      throw new Error(JSON.stringify({ passages, contacts, piers }));
    }
    return { parts: Object.fromEntries(keys.map(id => {
      const { prisms, ...summary } = parts[id];
      return [id, { ...summary, prisms: prisms.length }];
    })), passages, contacts, piers };
  });
}
