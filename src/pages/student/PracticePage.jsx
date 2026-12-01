import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Gauge, Hand, Info, MousePointer2, PenLine, RotateCcw } from 'lucide-react';
import HandwritingCanvas from '../../components/HandwritingCanvas.jsx';

export default function PracticePage() {
  const navigate = useNavigate();
  const [strokes, setStrokes] = useState([]);
  const [penSeen, setPenSeen] = useState(false);
  const [pressureSeen, setPressureSeen] = useState(false);
  const touchAvailable = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;

  // Records what the device actually sends, so the chips reflect real input
  const onInput = (type, pressure) => {
    if (type === 'pen') {
      setPenSeen(true);
      if (pressure > 0) setPressureSeen(true);
    }
  };

  return (
    <section className="st-page">
      <Link to="/student" className="st-back">
        <ArrowLeft size={14} /> Dashboard
      </Link>

      <div className="st-hero">
        <div>
          <h1 className="st-title">Make yourself comfortable.</h1>
          <p className="st-muted">Test your pen, find your line. This page is just for you.</p>
        </div>
        <div className="st-actions">
          <button className="st-btn st-btn-outline" onClick={() => setStrokes([])}>
            <RotateCcw size={15} /> Clear
          </button>
          <button className="st-btn st-btn-primary" onClick={() => navigate('/student')}>
            <ArrowRight size={15} /> I'm ready
          </button>
        </div>
      </div>

      <div className="st-chips">
        <Chip ok={penSeen} icon={PenLine} label={penSeen ? 'Pen detected' : 'Pen not detected yet'} />
        <Chip ok={pressureSeen} icon={Gauge} label={pressureSeen ? 'Pressure supported' : 'Pressure not tested yet'} />
        <span className="st-chip-sep" />
        <Chip ok={touchAvailable} icon={Hand} label={touchAvailable ? 'Touch available' : 'No touch screen'} />
        <Chip ok icon={MousePointer2} label="Mouse fallback ready" />
      </div>

      <div className="st-card st-practice">
        <div className="st-label">Practice canvas</div>
        <HandwritingCanvas
          strokes={strokes}
          onStrokesChange={setStrokes}
          onInput={onInput}
          placeholder={
            <>
              <PenLine size={22} />
              <div className="ph-title">Try writing here to test your pen</div>
              <div className="ph-sub">No marks. No timer. Just a little practice.</div>
            </>
          }
        />
      </div>

      <div className="st-foot-line">
        <span><Info size={13} /> Tip: rest your palm naturally on the screen.</span>
        <span>Practice writing is not saved</span>
      </div>
    </section>
  );
}

function Chip({ ok, icon: Icon, label }) {
  return (
    <span className={`st-chip ${ok ? 'ok' : ''}`}>
      <Icon size={14} /> {label}
    </span>
  );
}
