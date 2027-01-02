import React, { useState } from 'react';

export default function Footer({ onLogin, onSignup }) {
  const [copied, setCopied] = useState(false);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const copyDemo = async () => {
    try {
      await navigator.clipboard.writeText('vendor@basfive.app / demo1234');
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  return (
    <footer className="site-footer pro-footer">
      <div className="page-container">
        {/* Top Quick-Access Card Strip */}
        <div className="footer-action-strip">
          <div>
            <div className="footer-strip-title">Try the live vendor console right now</div>
            <div className="footer-strip-sub">
              Pre-seeded demo shop ready — zero setup needed.
            </div>
          </div>
          <div className="footer-strip-actions">
            <button
              type="button"
              className="footer-copy-pill"
              onClick={copyDemo}
              title="Copy demo credentials"
            >
              <code>vendor@basfive.app · demo1234</code>
              <span className={`copy-tag ${copied ? 'done' : ''}`}>
                {copied ? 'Copied ✓' : 'Copy'}
              </span>
            </button>
            <button type="button" className="btn btn-vermilion btn-sm" onClick={onLogin}>
              Open console →
            </button>
          </div>
        </div>

        {/* Main 4-Column Grid */}
        <div className="footer-grid pro-footer-grid">
          <div className="footer-brand-col">
            <div className="brand-link" style={{ marginBottom: 14 }}>
              <img src="/icon.png" alt="BasFive" className="brand-icon-img" />
              <span className="brand-wordmark">BasFive</span>
              <span className="brand-tag">IN</span>
            </div>
            <p className="footer-desc">
              Live virtual queues and refundable token holds built to end
              &ldquo;Sir, bas 5 minute aur&rdquo; across India.
            </p>
            <div className="footer-status">
              <span className="status-dot" />
              <span>All queue services operational</span>
            </div>

            <div className="footer-social-pills" aria-label="Social links">
              <a
                href="https://github.com/nilanshukumarsingh/BasFive"
                target="_blank"
                rel="noreferrer"
                className="footer-social-pill"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.11.79-.25.79-.55v-2.16c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05.73.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.39-5.26 5.67.41.36.78 1.06.78 2.13v3.16c0 .3.21.66.8.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
                </svg>
                <span>GitHub</span>
              </a>
              <a
                href="https://www.linkedin.com/in/nilanshukumarsingh"
                target="_blank"
                rel="noreferrer"
                className="footer-social-pill"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77Z" />
                </svg>
                <span>LinkedIn</span>
              </a>
              <a
                href="mailto:nilanshukumarsingh2005@gmail.com"
                className="footer-social-pill"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect width="20" height="16" x="2" y="4" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                <span>Email</span>
              </a>
            </div>
          </div>

          <div className="footer-col">
            <h4>Product</h4>
            <a href="#live-board">Live Counter Board</a>
            <a href="#mobile-app">Mobile App</a>
            <a href="#before-after">Before vs. After</a>
            <a href="#how-it-works">How It Works</a>
            <a href="#engineering">Under the Hood</a>
          </div>

          <div className="footer-col">
            <h4>For Shops</h4>
            <a href="#live-board">Barber &amp; Salon</a>
            <a href="#live-board">Clinics &amp; Dental</a>
            <a href="#live-board">Campus Canteens</a>
            <a href="#live-board">Repair Desks</a>
          </div>

          <div className="footer-col">
            <h4>Account &amp; App</h4>
            <a
              href="https://expo.dev/accounts/nilanshu/projects/basfive/builds/2674fcc0-d385-41bb-b5d6-74faf8509062"
              target="_blank"
              rel="noreferrer"
            >
              Download Android App
            </a>
            <button type="button" className="footer-link-btn" onClick={onLogin}>
              Vendor Sign In
            </button>
            <button type="button" className="footer-link-btn" onClick={onSignup}>
              Create Free Account
            </button>
            <a
              href="https://github.com/nilanshukumarsingh/BasFive"
              target="_blank"
              rel="noreferrer"
            >
              Source on GitHub
            </a>
            <a
              href="https://github.com/nilanshukumarsingh/BasFive/blob/main/backend/db/init.sql"
              target="_blank"
              rel="noreferrer"
            >
              Database Schema
            </a>
          </div>
        </div>

        {/* Crisp Editorial Watermark with Vivid Solid Vermilion Period */}
        <div className="footer-wordmark-wrap" aria-hidden="true">
          <span className="footer-wordmark-text">BasFive</span>
          <span className="footer-wordmark-dot">.</span>
        </div>

        <div className="footer-bottom">
          <div>
            &copy; {new Date().getFullYear()} BasFive &middot; Built in India by{' '}
            <strong>Nilanshu Kumar Singh</strong>
          </div>
          <button type="button" className="footer-top-btn" onClick={scrollToTop}>
            ↑ Back to top
          </button>
        </div>
      </div>
    </footer>
  );
}
