const descriptorSize = 128;
const matchDistance = 0.5;

function isDescriptor(value) {
  return (Array.isArray(value) || value instanceof Float32Array) && value.length === descriptorSize &&
    Array.from(value).every(Number.isFinite);
}

export function faceMatches(reference, capture) {
  if (!isDescriptor(reference) || !isDescriptor(capture)) return false;
  let squaredDistance = 0;
  for (let i = 0; i < descriptorSize; i++) squaredDistance += (reference[i] - capture[i]) ** 2;
  return squaredDistance <= matchDistance ** 2;
}

const enrollmentKey = memberId => `gymbrw:face-enrollment:v1:${memberId}`;

export function readFaceEnrollment(storage, memberId) {
  const saved = storage.getItem(enrollmentKey(memberId));
  try {
    const value = JSON.parse(saved);
    return isDescriptor(value) ? value : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

export function saveFaceEnrollment(storage, memberId, descriptor) {
  if (!isDescriptor(descriptor)) throw new Error('Could not use that capture. Try again in better light.');
  storage.setItem(enrollmentKey(memberId), JSON.stringify(Array.from(descriptor)));
}

export function removeFaceEnrollment(storage, memberId) {
  storage.removeItem(enrollmentKey(memberId));
}
