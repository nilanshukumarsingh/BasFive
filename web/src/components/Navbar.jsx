import React, { useEffect, useState } from 'react';
import ThemeToggle from './ThemeToggle';

export default function Navbar({ onLogin, onSignup, onHome }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`site-nav ${scrolled ? 'is-scrolled' : ''}`}>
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
          <a href="#mobile-app">Mobile app</a>
          <a href="#live-shops">Shops</a>
          <a href="#faq">FAQ</a>
        </nav>

        <div className="site-nav-actions">
          <ThemeToggle />
          <button type="button" className="btn btn-ghost btn-sm" onClick={onLogin}>
            Sign in
          </button>
          <button type="button" className="btn btn-vermilion btn-sm" onClick={onSignup}>
            Get started
          </button>
        </div>
      </div>
    </header>
  );
}
