import React, { useState, useCallback, useEffect } from 'react';
import Scene from './components/ParticleScene';
import GeminiController from './components/GeminiController';
import { ParticleState, ParticleShape } from './types';
import { DEFAULT_STATE } from './constants';
import { Settings, Key } from 'lucide-react';

const App: React.FC = () => {
  const [particleState, setParticleState] = useState<ParticleState>(DEFAULT_STATE);
  const [apiKey, setApiKey] = useState<string | null>(process.env.API_KEY || null);
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);

  // Check for pre-selected key on mount (mostly for Veo/Gemini envs, but good practice)
  useEffect(() => {
    const checkKey = async () => {
        if (window.aistudio) {
            const hasKey = await window.aistudio.hasSelectedApiKey();
            if (hasKey) {
                // If the environment injects it, process.env.API_KEY might already be set,
                // but we trigger a re-render/ready state.
                setApiKey(process.env.API_KEY || "injected"); 
            }
        }
    };
    checkKey();
  }, []);

  const handleUpdate = useCallback((updates: Partial<ParticleState>) => {
    setParticleState(prev => ({ ...prev, ...updates }));
  }, []);

  const handleApiKeySelect = async () => {
      if (window.aistudio) {
          try {
             await window.aistudio.openSelectKey();
             // Assume success as per instructions
             setApiKey(process.env.API_KEY || "injected");
             setShowApiKeyModal(false);
          } catch (e) {
              console.error("Key selection failed", e);
          }
      } else {
        // Fallback for non-AI Studio environments (for testing)
        // In a real deployed app adhering strictly to prompt, we might rely solely on window.aistudio
        // but for robustness in preview, we show a message.
        alert("This app requires the Gemini API Key to be set in the environment or via the AI Studio selector.");
      }
  };

  return (
    <div className="relative w-full h-full bg-black">
      
      {/* 3D Scene Background */}
      <div className="absolute inset-0 z-0">
        <Scene currentState={particleState} />
      </div>

      {/* Gemini Controller UI */}
      <GeminiController 
        onUpdate={handleUpdate} 
        currentApiKey={apiKey}
        onApiKeyNeeded={() => setShowApiKeyModal(true)}
      />

      {/* Manual Controls / HUD (Bottom Overlay) */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-40 w-full max-w-2xl px-6">
        <div className="bg-black/30 backdrop-blur-md border border-white/10 rounded-full p-4 flex items-center justify-between shadow-2xl">
            <div className="flex items-center gap-4 text-sm font-mono text-gray-300">
                <div className="flex flex-col">
                    <span className="text-[10px] text-gray-500 uppercase">Shape</span>
                    <span className="text-white font-bold">{particleState.shape}</span>
                </div>
                <div className="h-6 w-px bg-white/10"></div>
                <div className="flex flex-col">
                    <span className="text-[10px] text-gray-500 uppercase">Expansion</span>
                    <span className="text-white font-bold">{particleState.expansion.toFixed(2)}</span>
                </div>
                 <div className="h-6 w-px bg-white/10"></div>
                <div className="flex flex-col">
                    <span className="text-[10px] text-gray-500 uppercase">Rotation</span>
                    <span className="text-white font-bold">{particleState.rotationSpeed.toFixed(2)}</span>
                </div>
            </div>

            {/* Manual Override Buttons (just in case vision fails) */}
            <div className="flex gap-2">
                {Object.values(ParticleShape).slice(0, 4).map(shape => (
                    <button
                        key={shape}
                        onClick={() => setParticleState(s => ({ ...s, shape }))}
                        className={`w-8 h-8 rounded-full border flex items-center justify-center transition-all ${particleState.shape === shape ? 'bg-white text-black border-white' : 'bg-transparent text-gray-500 border-white/20 hover:border-white/50'}`}
                        title={shape}
                    >
                        <span className="text-[10px]">{shape[0].toUpperCase()}</span>
                    </button>
                ))}
            </div>
        </div>
      </div>

      {/* API Key Modal */}
      {showApiKeyModal && (
        <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm">
            <div className="bg-zinc-900 border border-zinc-700 p-8 rounded-2xl max-w-md w-full text-center">
                <Key className="w-12 h-12 text-indigo-500 mx-auto mb-4" />
                <h2 className="text-2xl font-bold text-white mb-2">API Key Required</h2>
                <p className="text-gray-400 mb-6 text-sm">
                    This experience uses the Gemini Live API to analyze your gestures in real-time. 
                    Please select a paid project API key to continue.
                </p>
                
                <button 
                    onClick={handleApiKeySelect}
                    className="w-full bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600 text-white font-bold py-3 px-6 rounded-xl transition-all transform hover:scale-[1.02]"
                >
                    Select API Key
                </button>
                
                <p className="mt-4 text-[10px] text-gray-600">
                    <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" rel="noreferrer" className="underline hover:text-gray-400">
                        View Billing Documentation
                    </a>
                </p>
            </div>
        </div>
      )}
    </div>
  );
};

export default App;