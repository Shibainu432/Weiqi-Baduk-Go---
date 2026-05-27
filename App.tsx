import React, { useState, useEffect, useRef } from 'react';
import Board from '@sabaki/go-board';

// Sabaki board coordinates wrapper
// get / set use [x, y], x left to right, y top to bottom.

export default function App() {
  const [board, setBoard] = useState(Board.fromDimensions(19, 19));
  const [history, setHistory] = useState<string[]>([]);
  const [status, setStatus] = useState<string>('Initializing KataGo... this might take 30s as it downloads the engine.');
  const [isBotThinking, setIsBotThinking] = useState(true); // Don't allow click initially
  const [engineReady, setEngineReady] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);

  useEffect(() => {
    // Check if KataGo engine is ready
    const timer = setInterval(() => {
       fetch('/api/status').then(r => r.json()).then(data => {
         if (data.status === 'ready') {
            setStatus('Ready! You play Black.');
            setIsBotThinking(false);
            setEngineReady(true);
            clearInterval(timer);
         }
       }).catch(console.error);
    }, 2000);
    return () => clearInterval(timer);
  }, []);

  const makeBotMove = async (currentHistory: string[], colorToPlay: 'B' | 'W' = 'W') => {
    setIsBotThinking(true);
    setStatus(`KataGo is thinking as ${colorToPlay === 'B' ? 'Black' : 'White'}...`);
    try {
      const res = await fetch('/api/genmove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ history: currentHistory, color: colorToPlay })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);

      // KataGo returns e.g. 'D16' or 'pass' or 'resign'
      const moveStr = data.move.trim();
      
      if (moveStr.toLowerCase() === 'resign') {
        setStatus(`KataGo (${colorToPlay}) resigned!`);
        setAutoPlay(false);
      } else if (moveStr.toLowerCase() === 'pass') {
        setHistory(h => {
          if (h.length !== currentHistory.length) return h;
          setStatus(`KataGo (${colorToPlay}) passes.`);
          setIsBotThinking(false);
          return [...h, `${colorToPlay} pass`];
        });
      } else {
        const vertex = board.parseVertex(moveStr);
        setHistory(h => {
           if (h.length !== currentHistory.length) return h;
           setBoard(b => b.makeMove(colorToPlay === 'B' ? 1 : -1, vertex));
           setStatus(`Your turn. (${colorToPlay === 'B' ? 'White' : 'Black'})`);
           setIsBotThinking(false);
           return [...h, `${colorToPlay} ${moveStr}`];
        });
      }
    } catch (err: any) {
      console.error(err);
      setStatus('Error: ' + err.message);
      setIsBotThinking(false);
      setAutoPlay(false);
    }
  };

  useEffect(() => {
    if (autoPlay && !isBotThinking && engineReady) {
      const turnColor = history.length % 2 === 0 ? 'B' : 'W';
      makeBotMove(history, turnColor);
    }
  }, [autoPlay, history.length, isBotThinking, engineReady]);

  const handleIntersectionClick = (x: number, y: number) => {
    if (!engineReady || isBotThinking || autoPlay) return;

    // Check if move is valid
    if (!board.isValid(1, [x, y])) {
      setStatus('Invalid move!');
      return;
    }

    const newBoard = board.makeMove(1, [x, y]);
    setBoard(newBoard);
    
    // Construct vertex string
    const vertexStr = newBoard.stringifyVertex([x, y]);
    const newHistory = [...history, 'B ' + vertexStr];
    setHistory(newHistory);
    
    makeBotMove(newHistory);
  };

  const resetGame = () => {
    setAutoPlay(false);
    setBoard(Board.fromDimensions(19, 19));
    setHistory([]);
    setStatus('New game! You play Black.');
    setIsBotThinking(false); // Force stop thinking visually, though the backend request may still be inflight. It's fine for this prototype.
  };

  return (
    <div className="w-full h-screen bg-[#0a0a0a] text-[#e0e0e0] font-sans flex flex-col md:flex-row overflow-hidden">
      {/* Left Panel: Go Board */}
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[#121212] overflow-y-auto">
         <div className="relative aspect-square w-full max-w-[680px] bg-[#c4a46c] shadow-[0_25px_50px_-12px_rgba(0,0,0,0.5)] p-[2px] rounded-sm">
            <div className="w-full h-full border-2 border-black/60 relative p-[22px]">
               {/* Grid drawing, 19x19 SVG is easiest */}
               <svg width="100%" height="100%" viewBox="-1 -1 20 20" className="opacity-90 absolute inset-0 mx-auto my-auto" style={{ width: 'calc(100% - 44px)', height: 'calc(100% - 44px)', overflow: 'visible' }}>
                  <defs>
                     <filter id="dropshadow" x="-20%" y="-20%" width="140%" height="140%">
                        <feDropShadow dx="0" dy="0.2" stdDeviation="0.2" floodOpacity="0.3" />
                     </filter>
                     <radialGradient id="blackstone" cx="30%" cy="30%" r="70%">
                        <stop offset="0%" stopColor="#444" />
                        <stop offset="100%" stopColor="#111" />
                     </radialGradient>
                     <radialGradient id="whitestone" cx="30%" cy="30%" r="70%">
                        <stop offset="0%" stopColor="#fff" />
                        <stop offset="100%" stopColor="#ccc" />
                     </radialGradient>
                  </defs>

                  {/* Labels */}
                  {Array.from({ length: 19 }).map((_, i) => (
                    <text key={`th-${i}`} x={i} y="-0.5" fontSize="0.4" textAnchor="middle" fill="rgba(120,60,0,0.8)" className="font-mono font-bold">{'ABCDEFGHJKLMNOPQRST'[i]}</text>
                  ))}
                  {Array.from({ length: 19 }).map((_, i) => (
                    <text key={`bh-${i}`} x={i} y="18.7" fontSize="0.4" textAnchor="middle" fill="rgba(120,60,0,0.8)" className="font-mono font-bold">{'ABCDEFGHJKLMNOPQRST'[i]}</text>
                  ))}
                  {Array.from({ length: 19 }).map((_, i) => (
                    <text key={`lv-${i}`} x="-0.6" y={i + 0.15} fontSize="0.4" textAnchor="middle" fill="rgba(120,60,0,0.8)" className="font-mono font-bold">{19 - i}</text>
                  ))}
                  {Array.from({ length: 19 }).map((_, i) => (
                    <text key={`rv-${i}`} x="18.6" y={i + 0.15} fontSize="0.4" textAnchor="middle" fill="rgba(120,60,0,0.8)" className="font-mono font-bold">{19 - i}</text>
                  ))}
                  {/* Lines */}
                  {Array.from({ length: 19 }).map((_, i) => (
                    <line key={`h-${i}`} x1="0" y1={i} x2="18" y2={i} stroke="rgba(0,0,0,0.4)" strokeWidth="0.05" />
                  ))}
                  {Array.from({ length: 19 }).map((_, i) => (
                    <line key={`v-${i}`} x1={i} y1="0" x2={i} y2="18" stroke="rgba(0,0,0,0.4)" strokeWidth="0.05" />
                  ))}
                  {/* Star points */}
                  {[3, 9, 15].map(x => 
                    [3, 9, 15].map(y => (
                      <circle key={`star-${x}-${y}`} cx={x} cy={y} r="0.15" fill="rgba(0,0,0,0.8)" />
                    ))
                  )}

                  {/* Intersections (Click areas & Stones) */}
                  {Array.from({ length: 19 }).map((_, y) => 
                    Array.from({ length: 19 }).map((_, x) => {
                      const sign = board.get([x, y]);
                      const isEmpty = sign === 0;
                      const isLastMove = history[history.length - 1]?.endsWith(board.stringifyVertex([x, y]));

                      return (
                        <g 
                          key={`${x}-${y}`} 
                          onClick={() => handleIntersectionClick(x, y)} 
                          className={`cursor-pointer ${isEmpty && !isBotThinking && engineReady ? 'hover:opacity-100 opacity-0' : 'opacity-100'} transition-opacity`}
                        >
                          {/* Invisible wider click target */}
                          <rect x={x - 0.5} y={y - 0.5} width="1" height="1" fill="transparent" />
                          
                          {/* Black stone (or hover ghost) */}
                          {(sign === 1 || isEmpty) && (
                            <circle 
                              cx={x} cy={y} r="0.48" 
                              fill="url(#blackstone)" 
                              filter="url(#dropshadow)"
                              className={isEmpty ? "opacity-30" : ""}
                            />
                          )}

                          {/* White stone */}
                          {sign === -1 && (
                            <circle 
                              cx={x} cy={y} r="0.48" 
                              fill="url(#whitestone)" 
                              filter="url(#dropshadow)" 
                            />
                          )}

                          {/* Last move indicator */}
                          {isLastMove && (
                            <circle 
                              cx={x} cy={y} r="0.25" 
                              fill="transparent" 
                              stroke={sign === 1 ? "#fff" : "#000"} 
                              strokeWidth="0.05" 
                            />
                          )}
                        </g>
                      );
                    })
                  )}
               </svg>
            </div>
         </div>
      </div>

      {/* Right Panel: Info & Controls */}
      <div className="w-full md:w-[380px] border-t md:border-t-0 md:border-l border-white/10 flex flex-col p-8 bg-[#0a0a0a] overflow-y-auto shrink-0">
        <div className="mb-8">
          <h1 className="font-serif text-3xl italic mb-2">
            KataGo <span className="text-xs font-sans not-italic text-purple-400 align-top ml-1 uppercase tracking-widest">v1.16.4</span>
          </h1>
          <p className="text-xs text-white/40 uppercase tracking-[0.2em] mb-4">Standard Match &bull; 19x19</p>
          <div className="text-sm font-serif italic text-purple-200/80">
            {status}
          </div>
        </div>

        {/* Player Stats */}
        <div className="space-y-6 mb-12">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-white/40 uppercase tracking-wider mb-1">Black (You)</div>
              <div className="text-xl font-medium">Player</div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-purple-400 uppercase tracking-wider mb-1">White (AI)</div>
              <div className="text-xl font-medium">KataGo <span className="text-xs text-white/20">b20</span></div>
            </div>
          </div>
        </div>

        {/* History / Analysis Panel */}
        <div className="bg-white/5 rounded-lg p-6 border border-white/10 mb-8 max-h-[250px] flex flex-col shrink">
          <div className="flex justify-between text-[10px] tracking-widest uppercase text-white/50 mb-3 shrink-0">
            <span>Move History</span>
            <span className="text-purple-400">{history.length}</span>
          </div>
          
          <div className="text-xs text-white/40 font-mono flex flex-col gap-1 overflow-y-auto pr-2 flex-1">
             {history.length === 0 ? "No moves yet." : null}
             {history.map((m, i) => (
               <div key={i}>{Math.floor(i/2)+1}. {m}</div>
             ))}
          </div>
        </div>

        {/* Actions */}
        <div className="mt-auto space-y-3 shrink-0">
          <button 
            onClick={() => setAutoPlay(prev => !prev)}
            disabled={!engineReady}
            className={`w-full py-4 border ${autoPlay ? 'bg-purple-600/20 border-purple-500/50 text-purple-200' : 'border-white/20 hover:border-white/40'} text-xs uppercase tracking-widest transition-colors disabled:opacity-30 disabled:hover:border-white/20`}
          >
            {autoPlay ? 'Stop Auto Play' : 'Auto Play (AI vs AI)'}
          </button>
          <button 
            onClick={() => {
              const newHistory = [...history, 'B pass'];
              setHistory(newHistory);
              makeBotMove(newHistory);
            }}
            disabled={isBotThinking || !engineReady || autoPlay}
            className="w-full py-4 border border-white/20 hover:border-white/40 text-xs uppercase tracking-widest transition-colors disabled:opacity-30 disabled:hover:border-white/20"
          >
            Pass
          </button>
          <button 
            onClick={resetGame}
            disabled={isBotThinking && engineReady}
            className="w-full py-4 border border-white/20 hover:border-white/40 text-xs uppercase tracking-widest transition-colors disabled:opacity-30 disabled:hover:border-white/20"
          >
            Resign / New Game
          </button>
        </div>

        {/* Footer Info */}
        <div className="mt-8 pt-6 border-t border-white/5 text-[10px] text-white/30 flex justify-between shrink-0">
          <span>MOVE {history.length}</span>
          <span>NO TIME LIMIT</span>
        </div>
      </div>
    </div>
  );
}
