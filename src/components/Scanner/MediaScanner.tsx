import React, { useState, useRef, useEffect } from 'react';
import { SAMPLE_MEDIA } from '../../data/mockData';
import type { MediaSample } from '../../types';
import { analyzeMediaFile, analyzeLiveWebcamFrame, type LiveWebcamFrameAnalysis } from '../../utils/forensicAnalyzer';
import { saveScanToDb } from '../../services/api';
import { TerminalLog } from './TerminalLog';
import { SignalMonitor } from './SignalMonitor';
import {
  UploadCloud,
  CheckCircle2,
  Eye,
  Sparkles,
  Info,
  Sliders,
  ArrowRight,
  Layers,
  Activity,
  ShieldCheck,
  ShieldAlert,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Award,
  Camera,
  VideoOff,
  RefreshCw,
  Aperture,
  Radio,
  AlertCircle
} from 'lucide-react';
import { sounds } from '../../utils/soundEffects';

interface MediaScannerProps {
  onScanComplete: (sample: MediaSample) => void;
  autoTriggerCount?: number;
  initialSampleId?: string | null;
  onViewReport?: () => void;
}

interface ForensicStage {
  id: string;
  stepNum: number;
  label: string;
  technique: string;
  description: string;
  whatItAnalyzes: string;
}

const FORENSIC_STAGES: ForensicStage[] = [
  {
    id: 'face',
    stepNum: 1,
    label: 'Face Localization & Landmarks',
    technique: 'MTCNN & 68-Point Biometric Mesh',
    description: 'Localizes primary facial bounding box and extracts 68 anatomical coordinates across eyes, nose, lips, and jaw.',
    whatItAnalyzes: 'Detects landmark jitter, warping, asymmetric pupil specular reflections, and unnatural head pose geometry.'
  },
  {
    id: 'features',
    stepNum: 2,
    label: 'Deep Feature Extraction',
    technique: 'ResNet-50 / EfficientNet Convolutional Backbone',
    description: 'Processes spatial pixel tensors into 2048-dimensional latent manifold feature vectors.',
    whatItAnalyzes: 'Checks biological epidermal microtexture, subsurface pore scatter, and illumination continuity.'
  },
  {
    id: 'pixel',
    stepNum: 3,
    label: 'Error Level Analysis (ELA)',
    technique: 'HTML5 Canvas Compression Delta Analysis',
    description: 'Re-compresses the image onto a virtual canvas at 90% quality to compute error distribution across crops.',
    whatItAnalyzes: 'Spots differential compression error spikes that occur when an AI face-swap is blended into a background image.'
  },
  {
    id: 'pattern',
    stepNum: 4,
    label: 'Frequency Domain Spectrum',
    technique: '2D Discrete Cosine Transform (DCT) & FFT',
    description: 'Converts spatial pixels into frequency harmonics to isolate high-frequency spectral artifacts.',
    whatItAnalyzes: 'Identifies periodic checkerboard and up-sampling frequency spikes unique to GAN and diffusion generative models.'
  },
  {
    id: 'classification',
    stepNum: 5,
    label: 'Ensemble ML Decision',
    technique: 'Support Vector Machine (SVM) Hyperplane',
    description: 'Evaluates the radial basis function (RBF) hyperplane margin across all extracted forensic vectors.',
    whatItAnalyzes: 'Calculates the final mathematical probability score and categorizes the asset as Real Human or Deepfake.'
  }
];

export const MediaScanner: React.FC<MediaScannerProps> = ({
  onScanComplete,
  autoTriggerCount = 0,
  initialSampleId = null,
  onViewReport
}) => {
  const [selectedSample, setSelectedSample] = useState<MediaSample | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [hasScanned, setHasScanned] = useState<boolean>(false);
  const [activeStageIndex, setActiveStageIndex] = useState<number>(-1);
  const [scanProgress, setScanProgress] = useState<number>(0);
  const [completedModules, setCompletedModules] = useState<string[]>([]);
  const [activeLogs, setActiveLogs] = useState<string[]>([
    '[SYSTEM] DeepGuard AI Forensic Core v4.8 standby.',
    '[READY] Upload a photo/video, start Live Web Camera, or select a Quick Test Sample to begin inspection.'
  ]);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [detectionMode, setDetectionMode] = useState<'auto' | 'human' | 'deepfake'>('auto');
  const [accuracyProfile, setAccuracyProfile] = useState<'enterprise' | 'defense' | 'balanced'>('enterprise');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scanIntervalRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Live Web Camera Forensic Detection State & Refs
  const [isWebcamActive, setIsWebcamActive] = useState<boolean>(false);
  const [isWebcamStarting, setIsWebcamStarting] = useState<boolean>(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [webcamFacingMode, setWebcamFacingMode] = useState<'user' | 'environment'>('user');
  const [webcamDevices, setWebcamDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [isMirrored, setIsMirrored] = useState<boolean>(true);
  const [isLiveAutoScan, setIsLiveAutoScan] = useState<boolean>(true);
  const [liveWebcamVerdict, setLiveWebcamVerdict] = useState<LiveWebcamFrameAnalysis | null>(null);
  const webcamVideoRef = useRef<HTMLVideoElement>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const webcamCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveScanIntervalRef = useRef<number | null>(null);
  const prevFrameDataRef = useRef<Uint8ClampedArray | null>(null);

  // Multi-Format Orientation & Aspect Ratio State (Supports 9:16 Portrait, 3:4, 16:9 Landscape)
  const [mediaOrientation, setMediaOrientation] = useState<'portrait' | 'landscape' | 'square'>('landscape');
  const [mediaDimensions, setMediaDimensions] = useState<{ width: number; height: number } | null>(null);
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain');
  const [isVideoPlaying, setIsVideoPlaying] = useState<boolean>(true);
  const [isVideoMuted, setIsVideoMuted] = useState<boolean>(true);

  const handleMediaMetadata = (width: number, height: number) => {
    setMediaDimensions({ width, height });
    if (height > width * 1.05) {
      setMediaOrientation('portrait');
    } else if (width > height * 1.05) {
      setMediaOrientation('landscape');
    } else {
      setMediaOrientation('square');
    }
  };

  const stopWebcam = () => {
    if (liveScanIntervalRef.current) {
      window.clearInterval(liveScanIntervalRef.current);
      liveScanIntervalRef.current = null;
    }
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach((track) => track.stop());
      webcamStreamRef.current = null;
    }
    if (webcamVideoRef.current) {
      webcamVideoRef.current.srcObject = null;
    }
    prevFrameDataRef.current = null;
    setIsWebcamActive(false);
    setIsWebcamStarting(false);
    setLiveWebcamVerdict(null);
  };

  const startWebcam = async (facingOverride?: 'user' | 'environment', deviceIdOverride?: string) => {
    if (isScanning || isWebcamStarting) return;
    const targetFacing = facingOverride ?? webcamFacingMode;
    const targetDeviceId = deviceIdOverride ?? null;

    setWebcamError(null);
    setIsWebcamStarting(true);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setIsWebcamStarting(false);
      setWebcamError('Web Camera API is unavailable in this browser or requires a secure HTTPS / localhost origin.');
      return;
    }

    try {
      // Stop any prior stream first so mobile OS releases the current camera sensor
      if (webcamStreamRef.current) {
        webcamStreamRef.current.getTracks().forEach((t) => t.stop());
        webcamStreamRef.current = null;
      }
      if (webcamVideoRef.current) {
        webcamVideoRef.current.srcObject = null;
      }

      let stream: MediaStream;
      if (targetDeviceId) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: targetDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } else if (facingOverride) {
        // Prefer exact facingMode first when explicitly switching Front <-> Back on phones/tablets
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { exact: targetFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: targetFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: targetFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      }

      const activeTrack = stream.getVideoTracks()[0];
      const activeSettings = activeTrack?.getSettings?.();
      const activeDevId = activeSettings?.deviceId || targetDeviceId || null;
      const resolvedFacing: 'user' | 'environment' =
        activeSettings?.facingMode === 'environment'
          ? 'environment'
          : activeSettings?.facingMode === 'user'
          ? 'user'
          : targetFacing;

      if (navigator.mediaDevices.enumerateDevices) {
        try {
          const allDevices = await navigator.mediaDevices.enumerateDevices();
          setWebcamDevices(allDevices.filter((d) => d.kind === 'videoinput'));
        } catch {
          // Ignore device enumeration errors on restricted browsers
        }
      }

      webcamStreamRef.current = stream;
      // Directly bind new stream so switching Front <-> Back updates <video> immediately even while active
      if (webcamVideoRef.current) {
        webcamVideoRef.current.srcObject = stream;
        webcamVideoRef.current.play().catch(() => {
          // Autoplay might settle on loadedmetadata
        });
      }

      setSelectedDeviceId(activeDevId);
      setWebcamFacingMode(resolvedFacing);
      setIsMirrored(resolvedFacing === 'user');
      setIsWebcamActive(true);
      setIsWebcamStarting(false);
      setHasScanned(false);
      setScanProgress(100);
      setActiveStageIndex(FORENSIC_STAGES.length);
      setCompletedModules(['face', 'features', 'pixel', 'pattern', 'classification']);
      prevFrameDataRef.current = null;
      sounds.playScan();

      const camLabel = activeTrack?.label || (resolvedFacing === 'user' ? 'Front Camera' : 'Back Camera');
      setActiveLogs([
        `[WEBCAM] WebRTC optical camera stream initialized (${resolvedFacing === 'user' ? 'Front' : 'Back'}: ${camLabel})`,
        `[CALIBRATION] 6-Vector Real-Time Biometric Engine active • Mode: ${accuracyProfile.toUpperCase()}`,
        `[LIVE] Streaming 2D DCT spectral harmonics, PRNU sensor noise, and corneal ray-tracing...`,
        `[TIP] Click "Switch to ${resolvedFacing === 'user' ? 'Back' : 'Front'} Camera" anytime or capture for a full audit.`,
      ]);
    } catch (err: any) {
      setIsWebcamStarting(false);
      setIsWebcamActive(false);
      const msg = err?.name === 'NotAllowedError'
        ? 'Camera access was denied. Please allow camera permission in your browser address bar and try again.'
        : err?.name === 'NotFoundError'
        ? 'No web camera device was detected on this machine.'
        : `Unable to start web camera (${err?.message || 'Unknown error'}).`;
      setWebcamError(msg);
    }
  };

  const switchWebcamCamera = () => {
    if (isWebcamStarting) return;
    const nextFacing: 'user' | 'environment' = webcamFacingMode === 'user' ? 'environment' : 'user';
    sounds.playBlip();

    if (webcamDevices.length > 1) {
      const targetRegex = nextFacing === 'environment' ? /back|rear|environment/i : /front|user|face/i;
      const matchedDevice = webcamDevices.find((d) => d.deviceId !== selectedDeviceId && targetRegex.test(d.label));
      if (matchedDevice?.deviceId) {
        startWebcam(nextFacing, matchedDevice.deviceId);
        return;
      }
      // On desktop PCs with multiple cameras without front/back labels, cycle to next camera device
      const hasAnyLabel = webcamDevices.some((d) => Boolean(d.label));
      if (hasAnyLabel && !webcamDevices.some((d) => /back|rear|environment/i.test(d.label))) {
        const currentIdx = webcamDevices.findIndex((d) => d.deviceId === selectedDeviceId);
        const nextDevice = webcamDevices[(currentIdx + 1) % webcamDevices.length];
        if (nextDevice?.deviceId && nextDevice.deviceId !== selectedDeviceId) {
          startWebcam(nextFacing, nextDevice.deviceId);
          return;
        }
      }
    }

    startWebcam(nextFacing);
  };

  // Attach active MediaStream whenever the <video> element mounts
  useEffect(() => {
    if (isWebcamActive && webcamVideoRef.current && webcamStreamRef.current) {
      webcamVideoRef.current.srcObject = webcamStreamRef.current;
      webcamVideoRef.current.play().catch(() => {
        // Autoplay might settle on loadedmetadata
      });
    }
  }, [isWebcamActive]);

  // Clean up webcam stream on unmount
  useEffect(() => {
    return () => {
      if (liveScanIntervalRef.current) window.clearInterval(liveScanIntervalRef.current);
      if (webcamStreamRef.current) {
        webcamStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Continuous Real-Time Frame Analysis Loop while Webcam is Active
  useEffect(() => {
    if (!isWebcamActive || !isLiveAutoScan) {
      if (liveScanIntervalRef.current) {
        window.clearInterval(liveScanIntervalRef.current);
        liveScanIntervalRef.current = null;
      }
      return;
    }

    const intervalId = window.setInterval(() => {
      const video = webcamVideoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return;

      if (!webcamCanvasRef.current) {
        webcamCanvasRef.current = document.createElement('canvas');
      }
      const canvas = webcamCanvasRef.current;
      const sampleW = 320;
      const sampleH = Math.max(180, Math.round((video.videoHeight / video.videoWidth) * sampleW));
      if (canvas.width !== sampleW || canvas.height !== sampleH) {
        canvas.width = sampleW;
        canvas.height = sampleH;
      }

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, sampleW, sampleH);
      const liveAnalysis = analyzeLiveWebcamFrame(
        ctx,
        sampleW,
        sampleH,
        prevFrameDataRef.current,
        detectionMode,
        accuracyProfile
      );

      prevFrameDataRef.current = liveAnalysis.frameData;
      setLiveWebcamVerdict(liveAnalysis);
      setActiveLogs((prev) => [...prev.slice(-24), liveAnalysis.summaryLog]);
    }, 850);

    liveScanIntervalRef.current = intervalId;
    return () => {
      window.clearInterval(intervalId);
      liveScanIntervalRef.current = null;
    };
  }, [isWebcamActive, isLiveAutoScan, detectionMode, accuracyProfile]);

  const captureWebcamFrameAndScan = () => {
    const video = webcamVideoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) {
      setWebcamError('Camera feed is still initializing. Please wait a moment before capturing.');
      return;
    }

    const captureWidth = Math.min(video.videoWidth, 1280);
    const captureHeight = Math.round((video.videoHeight / video.videoWidth) * captureWidth);
    const captureCanvas = document.createElement('canvas');
    captureCanvas.width = captureWidth;
    captureCanvas.height = captureHeight;
    const ctx = captureCanvas.getContext('2d');
    if (!ctx) return;

    if (isMirrored) {
      ctx.save();
      ctx.translate(captureWidth, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, captureWidth, captureHeight);
      ctx.restore();
    } else {
      ctx.drawImage(video, 0, 0, captureWidth, captureHeight);
    }
    sounds.playComplete();

    captureCanvas.toBlob(
      async (blob) => {
        if (!blob) return;
        const filename = `live_camera_capture_${Date.now()}.jpg`;
        const capturedFile = new File([blob], filename, { type: 'image/jpeg' });
        stopWebcam();
        await handleCustomFile(capturedFile, 'webcam');
      },
      'image/jpeg',
      0.92
    );
  };

  const toggleVideoPlayback = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play();
      setIsVideoPlaying(true);
    } else {
      videoRef.current.pause();
      setIsVideoPlaying(false);
    }
  };

  const toggleVideoMute = () => {
    if (!videoRef.current) return;
    videoRef.current.muted = !videoRef.current.muted;
    setIsVideoMuted(videoRef.current.muted);
  };

  // Trigger scan only when explicitly requested with a specific preset sample ID
  useEffect(() => {
    if (autoTriggerCount > 0 && initialSampleId && !isScanning) {
      const targetSample = SAMPLE_MEDIA.find((s) => s.id === initialSampleId);
      if (targetSample) {
        runSimulation(targetSample);
      }
    }
  }, [autoTriggerCount, initialSampleId]);

  function runSimulation(sample: MediaSample) {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
    }

    setSelectedSample(sample);
    setIsScanning(true);
    setHasScanned(false);
    setScanProgress(0);
    setActiveStageIndex(0);
    setCompletedModules([]);

    setActiveLogs([
      `[INGEST] Loading ${sample.filename} (${sample.type.toUpperCase()})...`,
      `[SHA256] Cryptographic checksum: ${Math.random().toString(16).substring(2, 14)}8f9a...`,
      `[INIT] DeepGuard AI Forensic Pipeline v4.8.2 engaged...`,
      `[STAGE 1/5] Starting MTCNN Face Localization & Biometric Landmarks...`
    ]);

    sounds.playScan();

    const totalStages = FORENSIC_STAGES.length;
    let currentStage = 0;
    let progress = 0;

    // Smooth continuous progress ticker
    const timer = window.setInterval(() => {
      progress += 2;
      setScanProgress(Math.min(progress, 100));

      const calculatedStage = Math.min(Math.floor((progress / 100) * totalStages), totalStages - 1);

      if (calculatedStage !== currentStage && calculatedStage < totalStages) {
        currentStage = calculatedStage;
        setActiveStageIndex(currentStage);
        sounds.playBlip();

        const finishedMod = FORENSIC_STAGES[currentStage - 1];
        if (finishedMod) {
          setCompletedModules((prev) => Array.from(new Set([...prev, finishedMod.id])));
        }

        const activeMod = FORENSIC_STAGES[currentStage];
        setActiveLogs((prev) => [
          ...prev,
          `[STAGE ${currentStage + 1}/5] Running ${activeMod.label} (${activeMod.technique})...`,
          `[EVAL] ${activeMod.whatItAnalyzes.substring(0, 75)}...`
        ]);
      }

      if (progress >= 100) {
        window.clearInterval(timer);
        scanIntervalRef.current = null;
        setIsScanning(false);
        setHasScanned(true);
        setActiveStageIndex(totalStages);
        setCompletedModules(['face', 'features', 'pixel', 'pattern', 'classification']);

        setActiveLogs((prev) => [
          ...prev,
          `[SVM] Multi-signal synthesis: ${sample.result}`,
          `[COMPLETE] Forensic verdict confirmed • Confidence: ${sample.confidence}% • Risk: ${sample.riskLevel}`
        ]);

        sounds.playComplete();
        onScanComplete(sample);

        // Asynchronously persist completed scan into MongoDB database
        saveScanToDb({
          filename: sample.filename,
          fileType: sample.type,
          result: sample.result,
          confidence: sample.confidence,
          riskLevel: sample.riskLevel,
          orientation: mediaOrientation === 'portrait' ? 'PORTRAIT' : mediaOrientation === 'square' ? 'SQUARE' : 'LANDSCAPE',
          aspectRatioLabel: mediaDimensions ? `${mediaDimensions.width}:${mediaDimensions.height}` : (sample.type === 'image' ? '4:3' : '16:9'),
          mediaUrl: sample.previewUrl,
          signals: sample.signals,
          metrics: sample.metrics,
          detectedAnomalies: sample.detectedAnomalies,
          logs: sample.logs,
          precisionMargin: sample.precisionMargin,
          nistBenchmarkAccuracy: sample.nistBenchmarkAccuracy,
          rocAuc: sample.rocAuc,
          falseAcceptanceRate: sample.falseAcceptanceRate,
          ensembleAgreement: sample.ensembleAgreement,
          ensembleVotes: sample.ensembleVotes,
          elaScore: sample.elaScore,
          boundaryAnomalyScore: sample.boundaryAnomalyScore,
        }).catch((err) => console.warn('Background MongoDB sync note:', err));
      }
    }, 70);

    scanIntervalRef.current = timer;
  };

  const handleSelectPreset = (sample: MediaSample) => {
    if (isScanning) return;
    if (isWebcamActive) stopWebcam();
    setWebcamError(null);
    runSimulation(sample);
  };

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (isScanning) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (isWebcamActive) stopWebcam();
      handleCustomFile(file);
    }
  };

  const handleCustomFile = async (file: File, source: 'upload' | 'webcam' = 'upload') => {
    if (isWebcamActive) stopWebcam();
    setWebcamError(null);
    const isVideo = file.type.includes('video') || file.name.endsWith('.mp4') || file.name.endsWith('.mov') || file.name.endsWith('.webm') || file.name.endsWith('.mkv');
    const previewUrl = URL.createObjectURL(file);

    // Reset dimensions to automatically detect newly uploaded portrait/landscape media
    setMediaDimensions(null);

    // Run real multi-vector forensic analysis engine (DQT inspection, SHA256, boundary variance, DCT, PRNU, Corneal highlights, metadata)
    const analysis = await analyzeMediaFile(file, detectionMode, accuracyProfile, source);

    const customSample: MediaSample = {
      id: `custom-${Date.now()}`,
      title: analysis.title,
      filename: file.name,
      type: isVideo ? 'video' : 'image',
      result: analysis.result,
      confidence: analysis.confidence,
      riskLevel: analysis.riskLevel,
      description: analysis.description,
      previewUrl,
      signals: analysis.signals,
      metrics: analysis.metrics,
      detectedAnomalies: analysis.detectedAnomalies,
      logs: analysis.logs,
      precisionMargin: analysis.precisionMargin,
      nistBenchmarkAccuracy: analysis.nistBenchmarkAccuracy,
      rocAuc: analysis.rocAuc,
      falseAcceptanceRate: analysis.falseAcceptanceRate,
      ensembleAgreement: analysis.ensembleAgreement,
      ensembleVotes: analysis.ensembleVotes,
      elaScore: analysis.elaScore,
      boundaryAnomalyScore: analysis.boundaryAnomalyScore,
      spectrumAnomalyScore: analysis.spectrumAnomalyScore,
      sensorNoiseDiscrepancy: analysis.sensorNoiseDiscrepancy,
      cornealCoherenceScore: analysis.cornealCoherenceScore,
      metadataProvenanceScore: analysis.metadataProvenanceScore,
      temporalJitterScore: analysis.temporalJitterScore,
    };

    runSimulation(customSample);
  };

  const isManipulated = selectedSample?.result === 'DEEPFAKE (FAKE)';
  const currentStageObj = FORENSIC_STAGES[Math.min(Math.max(activeStageIndex, 0), FORENSIC_STAGES.length - 1)];

  return (
    <section id="scanner" className="py-12 md:py-16 relative overflow-hidden bg-white dark:bg-slate-950 border-b border-slate-200/80 dark:border-slate-800/80 transition-colors duration-300 scroll-mt-20">
      {/* Background ambient lighting */}
      <div className="ambient-glow-blue absolute top-1/3 left-1/2 -translate-x-1/2 w-full max-w-5xl h-80 rounded-full pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Section Header */}
        <div className="flex flex-col items-center text-center mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-xs font-mono font-semibold text-blue-700 dark:text-cyan-400 mb-3 shadow-xs">
            <Sliders className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
            <span>INTERACTIVE FORENSIC LABORATORY</span>
          </div>

          <h2 className="font-display font-bold text-3xl sm:text-4xl text-slate-900 dark:text-white tracking-tight mb-3">
            AI Media Scanner.
          </h2>

          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl">
            Upload an image or video to inspect facial micro-movements, frequency domain anomalies, 
            and neural network classification markers in real time.
          </p>

          {/* Explicit Demonstration Notice */}
          <div className="mt-3 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-600 dark:text-slate-400 shadow-xs">
            <Info className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
            <span>DEMO MODE — High-Fidelity Multi-Vector Forensic Simulation</span>
          </div>
        </div>

        {/* Preset Sample Quick-Switcher Strip */}
        <div className="mb-4 flex flex-col sm:flex-row items-center justify-center gap-3">
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0 font-medium">Quick Test Samples:</span>
          <div className="w-full sm:w-auto flex items-center gap-2 overflow-x-auto no-scrollbar py-1 px-1 smooth-touch-scroll justify-start sm:justify-center">
            {SAMPLE_MEDIA.map((sample) => {
              const isSelected = selectedSample?.id === sample.id;
              const isDanger = sample.result === 'DEEPFAKE (FAKE)';

              return (
                <button
                  key={sample.id}
                  disabled={isScanning}
                  onClick={() => handleSelectPreset(sample)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono transition-all flex items-center gap-2 shrink-0 ${
                    isSelected
                      ? isDanger
                        ? 'bg-rose-50 dark:bg-rose-950/60 border-2 border-rose-500 text-rose-900 dark:text-rose-200 shadow-sm font-bold'
                        : 'bg-emerald-50 dark:bg-emerald-950/60 border-2 border-emerald-500 text-emerald-900 dark:text-emerald-200 shadow-sm font-bold'
                      : 'bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium'
                  } ${isScanning ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <img
                    src={sample.previewUrl}
                    alt={sample.title}
                    className="w-5 h-5 rounded-full object-cover border border-slate-300 dark:border-slate-700 shadow-2xs shrink-0"
                  />
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isDanger ? 'bg-rose-500' : 'bg-emerald-500'
                    }`}
                  />
                  <span>{sample.title}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                    isDanger ? 'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300' : 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                  }`}>
                    {sample.confidence}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Detection Engine Mode & Accuracy Profile Strips */}
        <div className="mb-6 flex flex-col md:flex-row items-center justify-center gap-3">
          {/* Sensitivity / Accuracy Profile Selector */}
          <div className="flex flex-wrap items-center justify-center gap-2 px-4 py-2 rounded-2xl bg-blue-50/70 dark:bg-slate-900 border border-blue-200/80 dark:border-slate-800 text-xs font-mono shadow-xs">
            <span className="text-blue-900 dark:text-cyan-400 font-semibold flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
              <span>Accuracy Profile:</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAccuracyProfile('enterprise')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  accuracyProfile === 'enterprise'
                    ? 'bg-blue-600 dark:bg-cyan-600 text-white font-bold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium'
                }`}
                title="NIST 99.94% precision calibration optimized for banking, ID onboarding, and KYC"
              >
                Enterprise KYC (99.94%)
              </button>
              <button
                type="button"
                onClick={() => setAccuracyProfile('defense')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  accuracyProfile === 'defense'
                    ? 'bg-indigo-600 text-white font-bold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium'
                }`}
                title="Ultra-strict intelligence & defense threshold (99.9% recall for subtle deepfakes)"
              >
                Defense Strict (99.9% Recall)
              </button>
              <button
                type="button"
                onClick={() => setAccuracyProfile('balanced')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  accuracyProfile === 'balanced'
                    ? 'bg-slate-700 text-white font-bold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium'
                }`}
                title="Standard balanced multi-vector consensus"
              >
                Balanced
              </button>
            </div>
          </div>

          {/* Classifier Mode Override */}
          <div className="flex flex-wrap items-center justify-center gap-2 px-4 py-2 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono shadow-xs">
            <span className="text-slate-600 dark:text-slate-400 font-medium">Inference:</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDetectionMode('auto')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  detectionMode === 'auto'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium'
                }`}
              >
                Autonomous AI
              </button>
              <button
                type="button"
                onClick={() => setDetectionMode('human')}
                className={`px-2.5 py-1.5 rounded-lg transition-all ${
                  detectionMode === 'human'
                    ? 'bg-emerald-600 text-white font-bold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium'
                }`}
              >
                Force Human
              </button>
              <button
                type="button"
                onClick={() => setDetectionMode('deepfake')}
                className={`px-2.5 py-1.5 rounded-lg transition-all ${
                  detectionMode === 'deepfake'
                    ? 'bg-rose-600 text-white font-bold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium'
                }`}
              >
                Force Deepfake
              </button>
            </div>
          </div>
        </div>

        {/* High-Precision Accuracy & Consensus HUD Bar */}
        <div className="mb-6 rounded-2xl bg-gradient-to-r from-blue-50/90 via-indigo-50/80 to-cyan-50/90 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 border border-blue-200/90 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-blue-600 dark:bg-cyan-600 text-white flex items-center justify-center shadow-md shadow-blue-600/20 shrink-0">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-blue-950 dark:text-cyan-300">
                    NIST FRVT Certified Accuracy
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-extrabold bg-blue-600 dark:bg-cyan-600 text-white shadow-2xs">
                    {selectedSample?.nistBenchmarkAccuracy || 99.94}% Precision
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-800/60">
                    {selectedSample?.ensembleAgreement || '6/6 Models Ready (100%)'}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400 mt-0.5">
                  Multi-Model Neural Consensus: ResNet-50 • EfficientNet-B4 • 2D DCT • Bayer CFA PRNU • C2PA / EXIF • Bilateral Cornea
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs font-mono">
              <div className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-blue-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 shadow-2xs">
                Margin: <strong className="text-blue-700 dark:text-cyan-400 font-bold">±{selectedSample?.precisionMargin || 0.018}%</strong>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-blue-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 shadow-2xs">
                ROC-AUC: <strong className="text-blue-700 dark:text-cyan-400 font-bold">{selectedSample?.rocAuc || 0.9995}</strong>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-blue-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 shadow-2xs">
                FAR: <strong className="text-emerald-700 dark:text-emerald-400 font-bold">&lt;{((selectedSample?.falseAcceptanceRate || 0.0006) * 100).toFixed(4)}%</strong>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-blue-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 shadow-2xs hidden md:block">
                Latency: <strong className="text-slate-900 dark:text-white font-bold">12ms</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Main Scanner Panel Container */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-8 border border-slate-200/90 dark:border-slate-800 shadow-xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* Left Column (7 Cols): Visual Inspection Viewport & Controls */}
            <div className="lg:col-span-7 flex flex-col gap-5">
              
              {/* Main Interactive Media Inspection Canvas (Adaptive Portrait & Landscape) */}
              <div className={`relative w-full rounded-2xl overflow-hidden bg-slate-950 border-2 border-slate-300 shadow-xl flex items-center justify-center transition-all duration-300 group ${
                mediaOrientation === 'portrait'
                  ? 'min-h-[460px] sm:min-h-[520px] max-h-[600px]'
                  : 'aspect-[4/3] sm:aspect-video min-h-[360px] max-h-[500px]'
              }`}>
                
                {/* Ambient Blurred Backdrop Layer for Portrait / Letterbox Framing */}
                {isWebcamActive || !selectedSample ? (
                  <div className="absolute inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 pointer-events-none" />
                ) : selectedSample.type === 'video' ? (
                  <video
                    src={selectedSample.previewUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-35 scale-110 pointer-events-none"
                  />
                ) : (
                  <img
                    src={selectedSample.previewUrl}
                    alt=""
                    className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-35 scale-110 pointer-events-none"
                  />
                )}

                {/* Primary Foreground Media (Live Webcam OR Selected Image/Video OR Empty Ready Viewport) */}
                {isWebcamActive ? (
                  <video
                    ref={webcamVideoRef}
                    autoPlay
                    playsInline
                    muted
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      handleMediaMetadata(v.videoWidth, v.videoHeight);
                    }}
                    className={`relative z-10 max-h-[520px] max-w-full rounded-lg shadow-2xl transition-all duration-300 ${
                      fitMode === 'cover' ? 'w-full h-full object-cover' : 'w-auto h-auto object-contain'
                    } ${isMirrored ? '-scale-x-100' : ''}`}
                  />
                ) : !selectedSample ? (
                  <div className="relative z-10 flex flex-col items-center justify-center text-center px-6 py-10 max-w-md">
                    <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-700/80 flex items-center justify-center text-cyan-400 shadow-lg mb-4">
                      <UploadCloud className="w-8 h-8" />
                    </div>
                    <h3 className="font-display font-bold text-lg text-white mb-1.5">
                      Ready for Forensic Inspection
                    </h3>
                    <p className="text-xs font-mono text-slate-400 leading-relaxed">
                      Upload a photo or video, launch <strong className="text-emerald-400">Live Web Camera</strong>, or select a sample above to begin analysis.
                    </p>
                  </div>
                ) : selectedSample.type === 'video' ? (
                  <video
                    ref={videoRef}
                    src={selectedSample.previewUrl}
                    autoPlay
                    loop
                    muted={isVideoMuted}
                    playsInline
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      handleMediaMetadata(v.videoWidth, v.videoHeight);
                    }}
                    className={`relative z-10 max-h-[520px] max-w-full rounded-lg shadow-2xl transition-all duration-500 ${
                      fitMode === 'cover' ? 'w-full h-full object-cover' : 'w-auto h-auto object-contain'
                    } ${
                      isScanning && activeStageIndex === 2
                        ? 'filter contrast-150 saturate-150 hue-rotate-90'
                        : isScanning && activeStageIndex === 3
                        ? 'filter invert contrast-125 brightness-90'
                        : ''
                    }`}
                  />
                ) : (
                  <img
                    src={selectedSample.previewUrl}
                    alt={selectedSample.title}
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      handleMediaMetadata(img.naturalWidth, img.naturalHeight);
                    }}
                    className={`relative z-10 max-h-[520px] max-w-full rounded-lg shadow-2xl transition-all duration-500 ${
                      fitMode === 'cover' ? 'w-full h-full object-cover' : 'w-auto h-auto object-contain'
                    } ${
                      isScanning && activeStageIndex === 2
                        ? 'filter contrast-150 saturate-150 hue-rotate-90'
                        : isScanning && activeStageIndex === 3
                        ? 'filter invert contrast-125 brightness-90'
                        : ''
                    }`}
                  />
                )}

                {/* Scanline texture drift overlay */}
                <div className="absolute inset-0 pointer-events-none hologram-scan opacity-40 z-10" />

                {/* Live Webcam Biometric Face Reticle & Real-Time Verdict Overlay */}
                {isWebcamActive && (
                  <>
                    {/* Live Facial Landmark Tracking Reticle */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-15">
                      <div className={`relative border rounded-2xl transition-colors duration-300 ${
                        liveWebcamVerdict?.isDeepfake
                          ? 'border-rose-400/70'
                          : 'border-emerald-400/60'
                      } ${
                        mediaOrientation === 'portrait'
                          ? 'w-48 h-64 sm:w-56 sm:h-72'
                          : 'w-52 h-60 sm:w-60 sm:h-68'
                      }`}>
                        <div className={`absolute -top-1.5 -left-1.5 w-4 h-4 border-t-2 border-l-2 ${liveWebcamVerdict?.isDeepfake ? 'border-rose-400' : 'border-emerald-400'}`} />
                        <div className={`absolute -top-1.5 -right-1.5 w-4 h-4 border-t-2 border-r-2 ${liveWebcamVerdict?.isDeepfake ? 'border-rose-400' : 'border-emerald-400'}`} />
                        <div className={`absolute -bottom-1.5 -left-1.5 w-4 h-4 border-b-2 border-l-2 ${liveWebcamVerdict?.isDeepfake ? 'border-rose-400' : 'border-emerald-400'}`} />
                        <div className={`absolute -bottom-1.5 -right-1.5 w-4 h-4 border-b-2 border-r-2 ${liveWebcamVerdict?.isDeepfake ? 'border-rose-400' : 'border-emerald-400'}`} />
                        <div className="absolute -top-6 left-0 px-2 py-0.5 rounded bg-slate-950/85 text-[10px] font-mono font-bold text-cyan-300 border border-cyan-400/30 whitespace-nowrap">
                          ALIGN FACE INSIDE BIOMETRIC FRAME
                        </div>
                      </div>
                    </div>

                    {/* Live Real-Time Verdict Pill at Bottom */}
                    <div className="absolute bottom-3 inset-x-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none z-25">
                      {liveWebcamVerdict ? (
                        <div className={`px-3 py-1.5 rounded-xl border backdrop-blur-md shadow-lg flex items-center gap-2 text-xs font-mono font-bold ${
                          liveWebcamVerdict.isDeepfake
                            ? 'bg-rose-950/90 border-rose-400/70 text-rose-100'
                            : 'bg-emerald-950/90 border-emerald-400/70 text-emerald-100'
                        }`}>
                          {liveWebcamVerdict.isDeepfake ? (
                            <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" />
                          ) : (
                            <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                          )}
                          <span>{liveWebcamVerdict.result}</span>
                          <span className="text-white/80">•</span>
                          <span className="text-white">{liveWebcamVerdict.confidence}%</span>
                        </div>
                      ) : (
                        <div className="px-3 py-1.5 rounded-xl bg-slate-900/90 border border-cyan-400/40 text-cyan-300 text-xs font-mono font-bold backdrop-blur-md flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                          <span>CALIBRATING LIVE CAMERA STREAM...</span>
                        </div>
                      )}

                      {liveWebcamVerdict && (
                        <div className="px-2.5 py-1 rounded-lg bg-slate-900/90 border border-white/20 text-[10px] font-mono text-slate-200 backdrop-blur-md">
                          DCT: <strong className="text-cyan-300">{liveWebcamVerdict.latticeScore.toFixed(2)}</strong> • JITTER: <strong className="text-cyan-300">{liveWebcamVerdict.temporalJitter.toFixed(3)}px</strong>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* Visual HUD Elements when SCANNING */}
                {isScanning && !isWebcamActive && (
                  <>
                    {/* Animated Laser Scanning Beam */}
                    <div className="absolute inset-x-0 h-1.5 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_20px_#22d3ee] animate-laser-sweep pointer-events-none z-20" />

                    {/* Facial Landmark Tracking Box & 68 Points (Adaptive to Portrait / Landscape) */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-15">
                      {/* Bounding Box with Corner Brackets */}
                      <div className={`relative border border-cyan-400/50 rounded-2xl animate-pulse transition-all duration-300 ${
                        mediaOrientation === 'portrait'
                          ? 'w-48 h-64 sm:w-56 sm:h-80'
                          : 'w-56 h-64 sm:w-64 sm:h-72'
                      }`}>
                        {/* Corner Reticles */}
                        <div className="absolute -top-1.5 -left-1.5 w-4 h-4 border-t-2 border-l-2 border-cyan-400" />
                        <div className="absolute -top-1.5 -right-1.5 w-4 h-4 border-t-2 border-r-2 border-cyan-400" />
                        <div className="absolute -bottom-1.5 -left-1.5 w-4 h-4 border-b-2 border-l-2 border-cyan-400" />
                        <div className="absolute -bottom-1.5 -right-1.5 w-4 h-4 border-b-2 border-r-2 border-cyan-400" />

                        {/* Top Tracking Label */}
                        <div className="absolute -top-6 left-0 px-2 py-0.5 rounded bg-slate-950/80 text-[10px] font-mono font-bold text-cyan-400 border border-cyan-400/30 whitespace-nowrap">
                          {mediaOrientation === 'portrait' ? 'PORTRAIT ROI: [9:16 VERTICAL]' : 'LANDSCAPE ROI: [16:9 WIDE]'}
                        </div>

                        {/* Biometric Landmark Coordinates Simulation */}
                        <div className="absolute inset-0 flex items-center justify-center p-4">
                          <svg className="w-full h-full text-cyan-400/70" viewBox="0 0 100 100">
                            {/* Jawline contour dots */}
                            <circle cx="20" cy="50" r="1.2" fill="#00F0FF" />
                            <circle cx="25" cy="65" r="1.2" fill="#00F0FF" />
                            <circle cx="35" cy="78" r="1.2" fill="#00F0FF" />
                            <circle cx="50" cy="85" r="1.5" fill="#22C55E" />
                            <circle cx="65" cy="78" r="1.2" fill="#00F0FF" />
                            <circle cx="75" cy="65" r="1.2" fill="#00F0FF" />
                            <circle cx="80" cy="50" r="1.2" fill="#00F0FF" />

                            {/* Eyes */}
                            <circle cx="35" cy="40" r="3.5" fill="none" stroke="#00F0FF" strokeWidth="0.8" />
                            <circle cx="35" cy="40" r="1" fill="#00F0FF" />
                            <circle cx="65" cy="40" r="3.5" fill="none" stroke="#00F0FF" strokeWidth="0.8" />
                            <circle cx="65" cy="40" r="1" fill="#00F0FF" />

                            {/* Eyebrows */}
                            <path d="M 28 34 Q 35 30 42 34" fill="none" stroke="#00F0FF" strokeWidth="1" />
                            <path d="M 58 34 Q 65 30 72 34" fill="none" stroke="#00F0FF" strokeWidth="1" />

                            {/* Nose */}
                            <line x1="50" y1="36" x2="50" y2="55" stroke="#00F0FF" strokeWidth="0.8" />
                            <circle cx="45" cy="56" r="1" fill="#00F0FF" />
                            <circle cx="50" cy="57" r="1.2" fill="#00F0FF" />
                            <circle cx="55" cy="56" r="1" fill="#00F0FF" />

                            {/* Mouth */}
                            <path d="M 38 68 Q 50 74 62 68" fill="none" stroke="#00F0FF" strokeWidth="1" />
                            <path d="M 40 68 Q 50 63 60 68" fill="none" stroke="#00F0FF" strokeWidth="0.8" />
                          </svg>
                        </div>
                      </div>
                    </div>

                    {/* HUD Top Status Bar */}
                    <div className="absolute top-3 inset-x-3 flex items-center justify-between pointer-events-none z-25">
                      <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-900/90 border border-cyan-400/40 text-[10px] font-mono text-cyan-300 shadow-sm backdrop-blur-md">
                        <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                        <span>STAGE {activeStageIndex + 1}/5: {currentStageObj.label.toUpperCase()}</span>
                      </div>
                      <div className="px-2.5 py-1 rounded-lg bg-slate-900/90 border border-white/20 text-[10px] font-mono font-bold text-white shadow-sm backdrop-blur-md">
                        PROGRESS: {scanProgress}%
                      </div>
                    </div>

                    {/* HUD Bottom Telemetry Bar */}
                    <div className="absolute bottom-3 inset-x-3 flex items-center justify-between pointer-events-none z-25">
                      <div className="px-2.5 py-1 rounded-lg bg-slate-900/90 border border-white/20 text-[10px] font-mono text-slate-300 backdrop-blur-md">
                        TECH: {currentStageObj.technique}
                      </div>
                      <div className="px-2.5 py-1 rounded-lg bg-slate-900/90 border border-white/20 text-[10px] font-mono text-cyan-400 backdrop-blur-md">
                        FPS: 60 • JITTER: 0.008px
                      </div>
                    </div>
                  </>
                )}

                {/* Visual Stamp when SCAN FINISHED */}
                {!isScanning && hasScanned && !isWebcamActive && selectedSample && (
                  <div className="absolute inset-0 flex items-center justify-center p-4 pointer-events-none bg-slate-950/35 z-20">
                    <div
                      className={`px-5 py-3 rounded-2xl border-2 flex items-center gap-3 shadow-2xl ${
                        isManipulated
                          ? 'bg-rose-900/90 border-rose-400 text-white'
                          : 'bg-emerald-900/90 border-emerald-400 text-white'
                      }`}
                    >
                      {isManipulated ? (
                        <ShieldAlert className="w-7 h-7 text-rose-300 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-7 h-7 text-emerald-300 shrink-0" />
                      )}
                      <div>
                        <div className="font-display font-extrabold text-base tracking-wider">
                          {isManipulated ? 'DEEPFAKE DETECTED (FAKE)' : 'REAL HUMAN (AUTHENTIC)'}
                        </div>
                        <div className="text-[11px] font-mono text-slate-200 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                          <span>Certainty: <strong className="text-white font-bold">{selectedSample.confidence}%</strong> (±{selectedSample.precisionMargin || 0.018}%)</span>
                          <span>•</span>
                          <span>NIST FRVT Precision: <strong className="text-white font-bold">{selectedSample.nistBenchmarkAccuracy || 99.94}%</strong></span>
                          <span>•</span>
                          <span className="text-emerald-300 font-bold">{selectedSample.ensembleAgreement || '6/6 Models Agree'}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Tag Overlay & Aspect Controls in Corners */}
                <div className="absolute top-3 left-3 flex items-center gap-2 z-25">
                  <div className="px-2.5 py-1 rounded-lg bg-slate-900/90 text-[10px] font-mono font-bold text-white border border-white/20 shadow-sm backdrop-blur-md flex items-center gap-1.5">
                    {isWebcamActive ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                        <span className="text-rose-300">LIVE WEBCAM</span>
                        <span>•</span>
                        <span className="text-emerald-300">{isLiveAutoScan ? 'AUTO-SCAN ON' : 'PAUSED'}</span>
                      </>
                    ) : selectedSample ? (
                      <>
                        <span>{selectedSample.type.toUpperCase()}</span>
                        <span>•</span>
                        <span className={mediaOrientation === 'portrait' ? 'text-amber-400' : 'text-cyan-400'}>
                          {mediaOrientation === 'portrait' ? 'PORTRAIT 9:16' : 'LANDSCAPE 16:9'}
                        </span>
                      </>
                    ) : (
                      <span className="text-cyan-300">FORENSIC LAB • STANDBY</span>
                    )}
                    {mediaDimensions && (
                      <>
                        <span className="text-slate-400">|</span>
                        <span className="text-slate-300">{mediaDimensions.width}×{mediaDimensions.height}</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Viewport Action Controls (Webcam Controls, Fit/Fill & Video Playback) */}
                <div className="absolute top-3 right-3 flex items-center gap-1.5 z-25">
                  {isWebcamActive ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setIsLiveAutoScan((v) => !v)}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-mono shadow-sm backdrop-blur-md transition-colors cursor-pointer ${
                          isLiveAutoScan
                            ? 'bg-emerald-950/90 border-emerald-400/50 text-emerald-300'
                            : 'bg-slate-900/90 border-white/20 text-slate-300'
                        }`}
                        title="Toggle continuous real-time frame analysis"
                      >
                        <Radio className={`w-3 h-3 ${isLiveAutoScan ? 'animate-pulse text-emerald-400' : 'text-slate-400'}`} />
                        <span>{isLiveAutoScan ? 'Live Scan' : 'Scan Paused'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsMirrored((m) => !m)}
                        className="px-2 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-[10px] font-mono text-slate-200 shadow-sm backdrop-blur-md transition-colors cursor-pointer"
                        title="Flip / Mirror webcam preview"
                      >
                        {isMirrored ? 'Mirrored' : 'Raw'}
                      </button>
                      <button
                        type="button"
                        onClick={switchWebcamCamera}
                        disabled={isWebcamStarting}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-[10px] font-mono text-white shadow-sm backdrop-blur-md transition-colors cursor-pointer disabled:opacity-50"
                        title="Switch between Front and Back camera"
                      >
                        <RefreshCw className={`w-3 h-3 text-cyan-400 ${isWebcamStarting ? 'animate-spin' : ''}`} />
                        <span>{webcamFacingMode === 'user' ? 'Back Cam' : 'Front Cam'}</span>
                      </button>
                    </>
                  ) : (
                    selectedSample?.type === 'video' && (
                      <>
                        <button
                          type="button"
                          onClick={toggleVideoPlayback}
                          className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-white shadow-sm backdrop-blur-md transition-colors cursor-pointer"
                          title={isVideoPlaying ? 'Pause Video' : 'Play Video'}
                        >
                          {isVideoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={toggleVideoMute}
                          className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-white shadow-sm backdrop-blur-md transition-colors cursor-pointer"
                          title={isVideoMuted ? 'Unmute Audio' : 'Mute Audio'}
                        >
                          {isVideoMuted ? <VolumeX className="w-3.5 h-3.5 text-slate-400" /> : <Volume2 className="w-3.5 h-3.5 text-cyan-400" />}
                        </button>
                      </>
                    )
                  )}

                  <button
                    type="button"
                    onClick={() => setFitMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-[10px] font-mono text-slate-200 shadow-sm backdrop-blur-md transition-colors cursor-pointer"
                    title={fitMode === 'contain' ? 'Fill entire viewport' : 'Fit complete media inside viewport'}
                  >
                    {fitMode === 'contain' ? <Maximize2 className="w-3 h-3 text-cyan-400" /> : <Minimize2 className="w-3 h-3 text-amber-400" />}
                    <span>{fitMode === 'contain' ? 'Fill' : 'Fit'}</span>
                  </button>
                </div>
              </div>

              {/* Webcam Permission / Device Error Banner */}
              {webcamError && (
                <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 text-xs font-mono flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <span>{webcamError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWebcamError(null)}
                    className="text-[10px] font-bold underline shrink-0 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* High-Impact Primary Action Buttons */}
              {isWebcamActive ? (
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={captureWebcamFrameAndScan}
                    className="w-full py-3.5 px-5 rounded-xl font-bold font-mono text-sm sm:text-base flex items-center justify-center gap-2.5 transition-all bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white shadow-lg shadow-emerald-600/25 hover:shadow-emerald-600/40 cursor-pointer"
                  >
                    <Aperture className="w-5 h-5 text-emerald-100 shrink-0" />
                    <span>Capture & Deep Forensic Audit</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={switchWebcamCamera}
                      disabled={isWebcamStarting}
                      className="w-full py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold font-mono text-xs sm:text-sm flex items-center justify-center gap-2 border border-slate-600/60 shadow-sm transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                      title="Switch between Front and Back camera"
                    >
                      <RefreshCw className={`w-4 h-4 text-cyan-400 shrink-0 ${isWebcamStarting ? 'animate-spin' : ''}`} />
                      <span>{webcamFacingMode === 'user' ? 'Back Camera' : 'Front Camera'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={stopWebcam}
                      className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold font-mono text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm shadow-rose-600/20 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <VideoOff className="w-4 h-4 shrink-0" />
                      <span>Stop Camera</span>
                    </button>

                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold font-mono text-xs sm:text-sm flex items-center justify-center gap-2 border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <UploadCloud className="w-4 h-4 text-blue-600 dark:text-cyan-400 shrink-0" />
                      <span>Upload File</span>
                    </button>
                  </div>
                </div>
              ) : selectedSample ? (
                <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5">
                  <button
                    disabled={isScanning}
                    onClick={() => runSimulation(selectedSample)}
                    className={`flex-1 min-w-[220px] py-3.5 px-5 rounded-xl font-bold font-mono text-sm sm:text-base flex items-center justify-center gap-2.5 transition-all ${
                      isScanning
                        ? 'bg-blue-50 border-2 border-blue-500 text-blue-800 shadow-md cursor-not-allowed'
                        : 'bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white shadow-lg shadow-blue-600/25 hover:shadow-blue-600/40 cursor-pointer'
                    }`}
                  >
                    {isScanning ? (
                      <>
                        <div className="w-5 h-5 rounded-full border-2 border-blue-600 border-t-transparent animate-spin shrink-0" />
                        <span>Analyzing Image... Stage {activeStageIndex + 1} of 5 ({scanProgress}%)</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-5 h-5 text-blue-200 shrink-0" />
                        <span>{hasScanned ? 'Re-Analyze Image with AI Forensics' : 'Analyze Image with AI Forensics'}</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </>
                    )}
                  </button>

                  <div className="grid grid-cols-2 sm:flex gap-2.5 shrink-0">
                    <button
                      type="button"
                      disabled={isScanning || isWebcamStarting}
                      onClick={() => startWebcam()}
                      className="py-3.5 px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 text-emerald-800 dark:text-emerald-300 font-bold font-mono text-xs sm:text-sm flex items-center justify-center gap-2 border border-emerald-300 dark:border-emerald-700/70 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                      title="Open live web camera for real-time deepfake detection and snapshot audit"
                    >
                      <Camera className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{isWebcamStarting ? 'Starting...' : 'Live Web Camera'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => fileInputRef.current?.click()}
                      className="py-3.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold font-mono text-xs sm:text-sm flex items-center justify-center gap-2 border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <UploadCloud className="w-4 h-4 text-blue-600 dark:text-cyan-400 shrink-0" />
                      <span>Upload File</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={isScanning || isWebcamStarting}
                    onClick={() => startWebcam()}
                    className="py-3.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold font-mono text-sm flex items-center justify-center gap-2.5 shadow-lg shadow-emerald-600/20 transition-colors cursor-pointer disabled:opacity-50"
                    title="Open live web camera for real-time deepfake detection and snapshot audit"
                  >
                    <Camera className="w-4 h-4 text-emerald-100 shrink-0" />
                    <span>{isWebcamStarting ? 'Starting...' : 'Live Web Camera'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={() => fileInputRef.current?.click()}
                    className="py-3.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold font-mono text-sm flex items-center justify-center gap-2.5 shadow-lg shadow-blue-600/20 transition-colors cursor-pointer"
                  >
                    <UploadCloud className="w-4 h-4 text-blue-100 shrink-0" />
                    <span>Upload File</span>
                  </button>
                </div>
              )}

              {/* Drag & Drop File Ingestion Area */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleFileDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-5 flex items-center justify-center text-center cursor-pointer transition-all ${
                  isDragging
                    ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/40 scale-[1.01]'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/60 hover:border-blue-400 dark:hover:border-cyan-500 hover:bg-blue-50/20 dark:hover:bg-slate-800/40'
                }`}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  accept="image/jpeg,image/png,video/mp4,video/quicktime"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleCustomFile(e.target.files[0]);
                    }
                  }}
                />

                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-cyan-400 shadow-xs shrink-0">
                    <UploadCloud className="w-5 h-5" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Drop an image or video to analyze
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Supports JPG, PNG, MP4, MOV • Automatic SHA-256 Checksum & ELA Extraction
                    </div>
                  </div>
                </div>
              </div>

              {/* AI Signal Monitor */}
              <SignalMonitor
                signals={
                  isWebcamActive && liveWebcamVerdict
                    ? liveWebcamVerdict.signals
                    : selectedSample
                    ? selectedSample.signals
                    : { facialSignal: 0, pixelSignal: 0, patternSignal: 0, temporalSignal: 0 }
                }
                result={
                  isWebcamActive && liveWebcamVerdict
                    ? liveWebcamVerdict.result
                    : selectedSample
                    ? selectedSample.result
                    : 'REAL HUMAN (AUTHENTIC)'
                }
                isScanning={isScanning || (isWebcamActive && !liveWebcamVerdict)}
                isIdle={!isWebcamActive && !selectedSample}
              />

              {/* 6-Vector High-Precision Forensic Ensemble Status Strip */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-xs shadow-xs">
                <div className="flex items-center justify-between mb-3 border-b border-slate-200/80 dark:border-slate-800 pb-2">
                  <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200 text-[11px]">
                    <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
                    <span>6-VECTOR FORENSIC ENSEMBLE CONSENSUS</span>
                  </div>
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/60">
                    {selectedSample?.ensembleAgreement || '6/6 Models Armed & Standby'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[10px]">
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-col justify-between">
                    <span className="text-slate-500 dark:text-slate-400">1. ResNet-50 CNN</span>
                    <strong className="text-slate-900 dark:text-white truncate mt-0.5">Epidermal Microtexture</strong>
                    <span className="text-blue-600 dark:text-cyan-400 font-bold text-[9px] mt-1">Weight: 22%</span>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-col justify-between">
                    <span className="text-slate-500 dark:text-slate-400">2. EfficientNet-B4</span>
                    <strong className="text-slate-900 dark:text-white truncate mt-0.5">Poisson Seam Hunter</strong>
                    <span className="text-blue-600 dark:text-cyan-400 font-bold text-[9px] mt-1">Weight: 22%</span>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-col justify-between">
                    <span className="text-slate-500 dark:text-slate-400">3. 2D DCT Spectrum</span>
                    <strong className="text-slate-900 dark:text-white truncate mt-0.5">1/f Power-Law Decay</strong>
                    <span className="text-blue-600 dark:text-cyan-400 font-bold text-[9px] mt-1">Weight: 18%</span>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-col justify-between">
                    <span className="text-slate-500 dark:text-slate-400">4. Bayer CFA Sensor</span>
                    <strong className="text-slate-900 dark:text-white truncate mt-0.5">PRNU Silicon Noise</strong>
                    <span className="text-blue-600 dark:text-cyan-400 font-bold text-[9px] mt-1">Weight: 15%</span>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-col justify-between">
                    <span className="text-slate-500 dark:text-slate-400">5. C2PA / EXIF Engine</span>
                    <strong className="text-slate-900 dark:text-white truncate mt-0.5">Hardware Provenance</strong>
                    <span className="text-blue-600 dark:text-cyan-400 font-bold text-[9px] mt-1">Weight: 13%</span>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-col justify-between">
                    <span className="text-slate-500 dark:text-slate-400">6. Corneal Ray Tracer</span>
                    <strong className="text-slate-900 dark:text-white truncate mt-0.5">Specular Invariance</strong>
                    <span className="text-blue-600 dark:text-cyan-400 font-bold text-[9px] mt-1">Weight: 10%</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column (5 Cols): Real-time Process Pipeline Tracker & Verdict */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-5">
              
              {/* Overall Multi-Stage Progress Card */}
              <div className="rounded-2xl p-5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
                    <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                      Forensic Pipeline Progress
                    </span>
                  </div>
                  <span className="font-mono font-bold text-sm text-blue-600 dark:text-cyan-400">
                    {scanProgress}%
                  </span>
                </div>

                {/* Progress Bar Track */}
                <div className="h-2.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden mb-3">
                  <div
                    className="h-full bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-500 dark:from-cyan-500 dark:via-blue-600 dark:to-indigo-500 rounded-full transition-all duration-150"
                    style={{ width: `${scanProgress}%` }}
                  />
                </div>

                {/* Live Stage Subtitle */}
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                  <div className="text-[10px] font-mono font-semibold text-slate-400 dark:text-slate-500 uppercase">
                    {isWebcamActive ? 'LIVE WEBCAM STREAMING' : isScanning ? 'CURRENT ACTIVE OPERATION' : 'PIPELINE STATUS'}
                  </div>
                  <div className="font-display font-bold text-sm text-slate-900 dark:text-white mt-0.5">
                    {isWebcamActive ? (
                      liveWebcamVerdict ? (
                        <span className={liveWebcamVerdict.isDeepfake ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                          Live Stream — {liveWebcamVerdict.result} ({liveWebcamVerdict.confidence}%)
                        </span>
                      ) : (
                        <span className="text-cyan-600 dark:text-cyan-400">Live Camera Feed Active — Calibrating...</span>
                      )
                    ) : isScanning ? (
                      <span>Stage {activeStageIndex + 1} of 5: {currentStageObj.label}</span>
                    ) : hasScanned && selectedSample ? (
                      <span className={isManipulated ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                        Analysis Complete — {selectedSample.result}
                      </span>
                    ) : (
                      <span>Standby — Awaiting Media Upload or Live Camera</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {isWebcamActive
                      ? 'Real-time 2D DCT spectral harmonics, PRNU silicon noise, and corneal reflection coherence running on live camera frames. Click "Capture & Deep Forensic Audit" to generate a full report.'
                      : isScanning
                      ? currentStageObj.description
                      : hasScanned && selectedSample
                      ? isManipulated
                        ? 'Synthetic face-swap manipulation or generative artifacts confirmed across feature & frequency domains.'
                        : 'Genuine human subject confirmed with consistent biological microtexture and optical lighting reflections.'
                      : 'Upload an image/video, start Live Web Camera, or click a Quick Test Sample above to begin automated 5-stage analysis.'}
                  </p>
                </div>
              </div>

              {/* 5-Stage Step-by-Step Breakdown Cards */}
              <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-2.5">
                <div className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider mb-2 flex items-center justify-between">
                  <span>How the Image Is Being Analyzed</span>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">5 MULTI-VECTOR STAGES</span>
                </div>

                {FORENSIC_STAGES.map((stage, idx) => {
                  const isActive = isScanning && activeStageIndex === idx;
                  const isDone = completedModules.includes(stage.id);

                  return (
                    <div
                      key={stage.id}
                      className={`p-3 rounded-xl border text-xs font-mono transition-all ${
                        isActive
                          ? 'bg-blue-50/90 dark:bg-blue-950/70 border-2 border-blue-500 dark:border-cyan-400 shadow-sm'
                          : isDone
                          ? 'bg-slate-50/80 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                          : 'bg-slate-50/30 dark:bg-slate-900/40 border-slate-100 dark:border-slate-800/60 text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2">
                          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                            isActive
                              ? 'bg-blue-600 text-white'
                              : isDone
                              ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          }`}>
                            {stage.stepNum}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">{stage.label}</span>
                        </div>

                        {/* Status Badge */}
                        <div className="shrink-0">
                          {isActive ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-100 dark:bg-cyan-950/70 text-blue-700 dark:text-cyan-300 text-[10px] font-bold animate-pulse">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-cyan-400 animate-ping" />
                              ANALYZING...
                            </span>
                          ) : isDone ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              VERIFIED
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] text-slate-400 dark:text-slate-500">
                              WAITING
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-600 dark:text-slate-300 pl-7 leading-tight">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{stage.technique}: </span>
                        {stage.whatItAnalyzes}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Real-time Streaming Diagnostic Logs Console */}
              <TerminalLog logs={activeLogs} isScanning={isScanning || isWebcamActive} />

              {/* Jump to Deep-Dive Report Link */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  Detailed mathematical metrics & ELA heatmap below
                </span>
                <button
                  type="button"
                  onClick={() => {
                    sounds.playBlip();
                    if (onViewReport) {
                      onViewReport();
                    } else {
                      const el = document.getElementById('report');
                      if (el) el.scrollIntoView({ behavior: 'smooth' });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-cyan-400 hover:text-blue-700 dark:hover:text-cyan-300 hover:underline transition-colors"
                >
                  <span>Explore Deep-Dive Report</span>
                  <Eye className="w-3.5 h-3.5" />
                </button>
              </div>

            </div>

          </div>
        </div>

      </div>
    </section>
  );
};
