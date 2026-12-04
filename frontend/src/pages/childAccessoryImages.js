const ACCESSORY_IMAGES = new Map([
  ['hoja', '/assets/accessories/wearables/green-leaf-shield.png'],
  ['estrella', '/assets/accessories/wearables/star-accessory.png'],
  ['escudo', '/assets/accessories/emblems/blue-lock-shield.png'],
  ['golden-sparkles', '/assets/accessories/effects/golden-sparkles.png'],
  ['pink-hearts', '/assets/accessories/effects/pink-hearts.png'],
  ['yellow-lightning', '/assets/accessories/effects/yellow-lightning.png'],
  ['globe-laurel-badge', '/assets/accessories/emblems/globe-laurel-badge.png'],
  ['community-shield-badge', '/assets/accessories/emblems/community-shield-badge.png'],
  ['blue-shield-laurel-badge', '/assets/accessories/emblems/blue-shield-laurel-badge.png'],
  ['cyber-security-emblem', '/assets/accessories/frames/cyber-security-emblem.png'],
  ['blue-angel-wings', '/assets/accessories/wearables/blue-angel-wings.png'],
  ['neon-pink-bow', '/assets/accessories/wearables/neon-pink-bow.png'],
  ['purple-angel-wings', '/assets/accessories/wearables/purple-angel-wings.png']
]);
const DEFAULT_FIXED_POSITION = Object.freeze({ x: 50, y: 50 });

export function getChildAccessoryImage(accessoryId) {
  return ACCESSORY_IMAGES.get(accessoryId) ?? null;
}

export function getChildAccessoryPlacement(accessoryId) {
  const image = getChildAccessoryImage(accessoryId);
  if (!image) {
    return { type: 'movable', layer: 'front', position: null };
  }
  if (image.startsWith('/assets/accessories/frames/')) {
    return { type: 'frame', layer: 'behind', position: DEFAULT_FIXED_POSITION };
  }
  if (image.includes('-wings.png')) {
    return { type: 'wings', layer: 'behind', position: DEFAULT_FIXED_POSITION };
  }
  return { type: 'movable', layer: 'front', position: null };
}
