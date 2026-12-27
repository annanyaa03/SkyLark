// Finds the hand in small pictures from the webcam. It runs apart from the page, so the globe stays smooth. Pictures are not saved or sent anywhere.
// This version of the library is used on purpose: newer ones report usage to Google.
const LIB = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21", MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
let finder = null;
onmessage = async e => {
  if (e.data === "start") {
    try {
      const { FilesetResolver, HandLandmarker } = await import(LIB + "/vision_bundle.mjs");
      finder = await HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(LIB + "/wasm"), { baseOptions: { modelAssetPath: MODEL, delegate: "CPU" }, runningMode: "VIDEO", numHands: 1, minHandDetectionConfidence: .6, minTrackingConfidence: .6 });
      postMessage({ ready: true });
    } catch (x) { postMessage({ error: String(x?.message || x) }); }
    return;
  }
  const { picture, time } = e.data, t = performance.now(); let points = null; try { points = finder.detectForVideo(picture, time).landmarks[0] || null; } catch {} picture.close(); postMessage({ points, took: performance.now() - t });
};
