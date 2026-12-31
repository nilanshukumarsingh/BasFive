import React from 'react';
import ThemeToggle from './ThemeToggle';

export default function Navbar({ onLogin, onSignup, onHome }) {
  return (
    <header className="site-nav">
      <div className="site-nav-inner">
        <a
          href="#top"
          className="brand-link"
          onClick={(e) => {
            if (onHome) {
              e.preventDefault();
              onHome();
            }
          }}
        >
          <img src="/icon.png" alt="BasFive" className="brand-icon-img" />
          <span className="brand-wordmark">BasFive</span>
          <span className="brand-tag">IN</span>
        </a>

        <nav className="site-nav-links" aria-label="Primary navigation">
          <a href="#live-board">Live board</a>
          <a href="#how-it-works">How it works</a>
          <a href="#before-after">Why BasFive</a>
          <a href="#engineering">Engineering</a>
        </nav>

        <div className="site-nav-actions">
          <ThemeToggle />
          <button type="button" className="btn btn-ghost btn-sm" onClick={onLogin}>
            Sign in
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onSignup}>
            Get started
          </button>
        </div>
      </div>
    </header>
  );
}
