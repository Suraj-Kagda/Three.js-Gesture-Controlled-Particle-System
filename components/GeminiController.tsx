import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality, FunctionDeclaration, Type } from '@google/genai';
import { GeminiControlProps, ParticleShape } from '../types';
import { MODEL_NAME, SYSTEM_INSTRUCTION } from '../constants';
import { Camera, Mic, Loader2, Radio } from 'lucide-react';

const FRAME_RATE = 2; // Low FPS is sufficient for gesture recognition and saves bandwidth
const JPEG_QUALITY = 0.5;

// Function Declaration for the tool Gemini will call
const updateVizTool: FunctionDeclaration = {
  name: 'updateVisualization',
  parameters: {
    type: Type.OBJECT,
    description: 'Updates the visual particle system state based on observed gestures.',
    properties: {
      shape: {
        type: Type.STRING,
        enum: Object.values(ParticleShape),
        description: 'The target shape of the particle system.',
      },
      color: {
        type: Type.STRING,
        description: 'Hex color code for the particles (e.g. #ff0000).',
      },
      expansion: {
        type: Type.NUMBER,
        description: 'Expansion factor (0.5 to 3.0).',
      },
      rotationSpeed: {
        type: Type.NUMBER,
        description: 'Rotation speed of the system (0.0 to 2.0).',
      },
    },
    required: [],
  },
};

const GeminiController: React.FC<GeminiControlProps> = ({ onUpdate, currentApiKey, onApiKeyNeeded }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Store the active session to close it properly
  const sessionRef = useRef<any>(null);
  const intervalRef = useRef<number | null>(null);

  const startStream = useCallback(async () => {
    if (!currentApiKey) {
      onApiKeyNeeded();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }

      const ai = new GoogleGenAI({ apiKey: currentApiKey });
      
      const sessionPromise = ai.live.connect({
        model: MODEL_NAME,
        callbacks: {
          onopen: () => {
            console.log("Gemini Live Connected");
            setIsConnected(true);
            setIsStreaming(true);
          },
          onmessage: async (message: LiveServerMessage) => {
            // Handle Tool Calls (The core logic)
            if (message.toolCall) {
              const responses = [];
              
              for (const fc of message.toolCall.functionCalls) {
                if (fc.name === 'updateVisualization') {
                  const args = fc.args as any;
                  // console.log("Gemini Control:", args);
                  
                  // Sanitize and dispatch updates
                  const updates: any = {};
                  if (args.shape) updates.shape = args.shape;
                  if (args.color) updates.color = args.color;
                  if (typeof args.expansion === 'number') updates.expansion = args.expansion;
                  if (typeof args.rotationSpeed === 'number') updates.rotationSpeed = args.rotationSpeed;
                  
                  onUpdate(updates);

                  // Add to responses array
                  responses.push({
                      id: fc.id,
                      name: fc.name,
                      response: { result: "ok" }
                  });
                }
              }

              // Send all responses back in one message if any tools were processed
              if (responses.length > 0) {
                  sessionPromise.then(session => {
                      session.sendToolResponse({
                          functionResponses: responses
                      });
                  });
              }
            }
          },
          onclose: () => {
            setIsConnected(false);
            setIsStreaming(false);
          },
          onerror: (err) => {
            console.error(err);
            setError("Connection error. Please refresh or check API key.");
            setIsConnected(false);
          }
        },
        config: {
          responseModalities: [Modality.AUDIO], // Required by API even if we only use tools
          systemInstruction: SYSTEM_INSTRUCTION,
          tools: [{ functionDeclarations: [updateVizTool] }],
        }
      });
      
      sessionRef.current = sessionPromise;

      // Start frame processing loop
      const ctx = canvasRef.current?.getContext('2d');
      
      intervalRef.current = window.setInterval(() => {
        if (!videoRef.current || !canvasRef.current || !ctx) return;
        
        // Draw video frame to canvas
        canvasRef.current.width = videoRef.current.videoWidth;
        canvasRef.current.height = videoRef.current.videoHeight;
        ctx.drawImage(videoRef.current, 0, 0);
        
        // Convert to base64
        const base64Data = canvasRef.current.toDataURL('image/jpeg', JPEG_QUALITY).split(',')[1];
        
        sessionPromise.then(session => {
            session.sendRealtimeInput({
                media: {
                    mimeType: 'image/jpeg',
                    data: base64Data
                }
            });
        });

      }, 1000 / FRAME_RATE);

    } catch (err) {
      console.error(err);
      setError("Failed to access camera or connect to API.");
    }
  }, [currentApiKey, onApiKeyNeeded, onUpdate]);

  const stopStream = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (sessionRef.current) {
        sessionRef.current.then((session: any) => session.close());
    }
    
    // Stop local tracks
    if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(t => t.stop());
    }

    setIsConnected(false);
    setIsStreaming(false);
  }, []);

  // Helpers for blob encoding if needed (simplified above to use toDataURL)
  
  return (
    <div className="absolute top-4 left-4 z-50 flex flex-col gap-4">
      {/* Hidden processing canvas */}
      <canvas ref={canvasRef} className="hidden" />
      
      <div className="bg-black/40 backdrop-blur-md border border-white/10 p-4 rounded-2xl w-72 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
            <h2 className="text-white font-bold text-sm uppercase tracking-wider flex items-center gap-2">
                <Radio className={`w-4 h-4 ${isConnected ? 'text-green-400 animate-pulse' : 'text-gray-400'}`} />
                Vision Control
            </h2>
            {isConnected ? (
                <button 
                    onClick={stopStream}
                    className="bg-red-500/20 hover:bg-red-500/40 text-red-200 text-xs px-2 py-1 rounded transition-colors"
                >
                    Disconnect
                </button>
            ) : (
                <button 
                    onClick={startStream}
                    className="bg-indigo-500 hover:bg-indigo-600 text-white text-xs px-3 py-1 rounded transition-colors flex items-center gap-1"
                >
                    {isStreaming ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Connect'}
                </button>
            )}
        </div>

        {/* Video Preview */}
        <div className="relative aspect-video bg-black rounded-lg overflow-hidden border border-white/10 mb-3">
             <video 
                ref={videoRef} 
                muted 
                autoPlay 
                playsInline 
                className={`w-full h-full object-cover ${isStreaming ? 'opacity-100' : 'opacity-30'}`} 
            />
            {!isStreaming && (
                <div className="absolute inset-0 flex items-center justify-center text-gray-500 text-xs">
                    Camera Off
                </div>
            )}
        </div>

        {error && (
            <div className="text-red-400 text-xs mb-2 bg-red-900/20 p-2 rounded border border-red-500/20">
                {error}
            </div>
        )}

        <div className="text-[10px] text-gray-400 space-y-1">
            <p className="font-semibold text-gray-300">Gestures:</p>
            <div className="grid grid-cols-2 gap-1">
                <span>❤️ Heart Shape</span>
                <span>✌️ Peace Sign (Saturn)</span>
                <span>✋ Open Hand (Flower)</span>
                <span>✊ Fist (Cube)</span>
                <span>👋 Wave (Firework)</span>
                <span>↔️ Expand/Contract</span>
            </div>
        </div>
      </div>
    </div>
  );
};

export default GeminiController;