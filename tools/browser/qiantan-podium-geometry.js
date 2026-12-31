async page => {
  await page.goto(page.url().split('/').slice(0, 3).join('/') + '/?map=city&measure=1');
  return await page.evaluate(async () => {
    const { qiantanComplexPrisms, qiantanLandmarks } = await import('/src/shanghai-qiantan.ts');
    const { BuildingObstacles } = await import('/src/obstacle-contact.ts');
    const { containsPoint } = await import('/src/point-in-polygon.ts');
    const response = await fetch('/maps/shanghai-city-v2/-3_9.tile');
    const tile = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
    const id = 'qiantan-centre-podium', footprint = tile.landmarkFootprints[id], anchor = tile.landmarks[id];
    const prisms = qiantanComplexPrisms(id, footprint);
    const system = new BuildingObstacles();
    system.add(prisms, 0, 0);
    const sweep = (a, b) => system.sweep(a, b, 0) ?? null;
    const firstHitHeight = (x, z, y0, y1) => {
      const fraction = sweep([x, y0, z], [x, y1, z]);
      return fraction === null ? null : y0 + fraction * (y1 - y0);
    };
    const checks = {
      'passage': [sweep([0, 1.4, -64], [0, 1.4, 3]), null],
      'bridge soffit': [firstHitHeight(0, -46, 1.4, 11.3), 10.53],
      'passage soffit': [firstHitHeight(0, -20, 1.4, 12), 6.65],
      'atrium opening': [firstHitHeight(24, -18.6, 24, 0.2), null],
      'atrium rim': [firstHitHeight(37.25, -18.6, 24, 21), 22.95],
      'hotel canopy': [firstHitHeight(-94.5, -3, 1.4, 6), 5.42],
      'office canopy': [firstHitHeight(77, -3, 1.4, 6), 5.42],
      'pillar': [sweep([-7, 1.4, -23], [-3, 1.4, -23]), 0.3225],
    };
    const bridge = prisms.find(p => p.base === 11.2 - .67);
    const toTower = (key, x, z) => {
      const [tx, tz] = tile.landmarks[key], yaw = tile.landmarkFootprints[key].yaw;
      const cos = Math.cos(footprint.yaw), sin = Math.sin(footprint.yaw);
      const px = x * cos + z * sin + anchor[0] - tx, pz = -x * sin + z * cos + anchor[1] - tz;
      return [px * Math.cos(yaw) - pz * Math.sin(yaw), px * Math.sin(yaw) + pz * Math.cos(yaw)];
    };
    const joints = [['qiantan-shangri-la', -52, -47], ['qiantan-centre', 47, -48]].map(([key, x, z]) => {
      const [u, v] = toTower(key, x, z);
      return { key, tower: containsPoint(tile.landmarkFootprints[key].rings, u, v), bridge: containsPoint(bridge.rings, x, z) };
    });
    const piers = [[-30, -47], [27, -48]].map(([x, z]) => containsPoint(bridge.rings, x, z));
    const model = qiantanLandmarks[id](footprint);
    let meshes = 0, triangles = 0;
    model.traverse(object => {
      if (object.geometry) {
        meshes++;
        triangles += object.geometry.attributes.position.count / 3;
        object.geometry.dispose();
        object.material.dispose();
      }
    });
    const result = { checks, joints, piers, meshes, triangles, prisms: prisms.length };
    if (joints.some(p => !p.tower || !p.bridge) || piers.includes(false) ||
        Object.values(checks).some(([actual, expected]) =>
          expected === null ? actual !== null : actual === null || Math.abs(actual - expected) > 0.02)) {
      throw new Error(JSON.stringify(result));
    }
    return result;
  });
}
