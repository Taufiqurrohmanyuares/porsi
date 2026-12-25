"use client";

import "../porsi.css";

export default function SplashScreen({ exiting = false }) {
  return (
    <div className={`pf pf-splash-wrap ${exiting ? "pf-splash-exit" : ""}`}>
      <div className="pf-app pf-splash-app">
        <div className="pf-splash-ambient" aria-hidden="true" />

        <div className="pf-splash-center">
          <div className="pf-splash-logo-ring" aria-hidden="true">
            <span className="pf-splash-glow" />
            <span className="pf-splash-ripple" />
            <img
              src="/logo.png"
              alt="Logo Porsi"
              width={88}
              height={88}
              className="pf-splash-logo"
            />
          </div>

          <div className="pf-splash-wordmark" aria-label="Porsi">
            <span className="pf-wm pf-wm-lg" aria-hidden="true">
              <span className="pf-sp-ch" style={{ "--d": "0.34s" }}>P</span>
              <span className="pf-sp-ch" style={{ "--d": "0.40s" }}>
                <svg className="pf-wm-o" viewBox="0 0 20 20">
                  <circle
                    cx="10"
                    cy="10"
                    r="8"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                  />
                  <circle className="pf-lgf" cx="10" cy="10" r="3.2" />
                </svg>
              </span>
              <span className="pf-sp-ch" style={{ "--d": "0.46s" }}>R</span>
              <span className="pf-sp-ch" style={{ "--d": "0.52s" }}>S</span>
              <span className="pf-sp-ch" style={{ "--d": "0.58s" }}>I</span>
            </span>
          </div>

          <p className="pf-splash-tag">Makan bareng. Bayar sesuai porsi.</p>
        </div>

        <div className="pf-splash-foot" aria-hidden="true">
          <div className="pf-splash-bar">
            <span />
          </div>
        </div>
      </div>
    </div>
  );
}
