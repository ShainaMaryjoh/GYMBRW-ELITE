import { ComputeSingleFaceDescriptorTask, DetectSingleFaceLandmarksTask, detectAllFaces, nets, tf, TinyFaceDetectorOptions } from '@vladmandic/face-api';
import detectorManifest from '@vladmandic/face-api/model/tiny_face_detector_model-weights_manifest.json';
import detectorUrl from '@vladmandic/face-api/model/tiny_face_detector_model.bin?url';
import landmarkManifest from '@vladmandic/face-api/model/face_landmark_68_tiny_model-weights_manifest.json';
import landmarkUrl from '@vladmandic/face-api/model/face_landmark_68_tiny_model.bin?url';
import recognitionManifest from '@vladmandic/face-api/model/face_recognition_model-weights_manifest.json';
import recognitionUrl from '@vladmandic/face-api/model/face_recognition_model.bin?url';

const models = [
  [nets.tinyFaceDetector, detectorManifest, detectorUrl],
  [nets.faceLandmark68TinyNet, landmarkManifest, landmarkUrl],
  [nets.faceRecognitionNet, recognitionManifest, recognitionUrl],
];
let loading;

// Vite serves the pinned weight files from the app's own origin. No camera data leaves this module.
async function loadModels() {
  // Select a bundled backend explicitly so TensorFlow does not fetch a WASM runtime.
  const webgl = await tf.setBackend('webgl').catch(() => false);
  if (!webgl && !(await tf.setBackend('cpu'))) throw new Error('No local face matching backend is available.');
  for (const [net, manifest, url] of models) {
    if (net.isLoaded) continue;
    const response = await fetch(url, { mode: 'same-origin' });
    if (!response.ok) throw new Error('Could not load the face model weights.');
    net.loadFromWeightMap(tf.io.decodeWeights(await response.arrayBuffer(), manifest[0].weights));
  }
  return describe;
}

async function describe(frame) {
  // Use run() promises so inference failures propagate to the camera dialog.
  const faces = await detectAllFaces(frame, new TinyFaceDetectorOptions({ inputSize: 320 })).run();
  if (faces.length === 0) throw new Error('No face found. Look straight at the camera in even light.');
  if (faces.length > 1) throw new Error('More than one face found. Make sure only your face is in view.');
  const face = new DetectSingleFaceLandmarksTask(Promise.resolve({ detection: faces[0] }), frame, true);
  const result = await new ComputeSingleFaceDescriptorTask(face.run(), frame).run();
  if (!result) throw new Error('Could not read that face. Look straight at the camera and try again.');
  return result.descriptor;
}

export function loadFaceModel() {
  loading ??= loadModels().catch(error => { loading = undefined; throw error; });
  return loading;
}
