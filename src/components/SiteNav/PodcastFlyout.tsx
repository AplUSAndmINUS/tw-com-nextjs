'use client';

import React, { useEffect, useRef } from 'react';
import { TwButton, TwChip } from '@/components/dsm';
import { ROUTES } from '@/content/site/navigation';
import styles from '@/app/home/ServiceDrawer.module.scss';

export interface PodcastFlyoutProps {
  open: boolean;
  onClose: () => void;
}

const TITLE = 'The Resonant Identity Podcast';
const BLURB =
  'Conversations about knowing who you are and what you stand for. Every episode, with its companion article, challenge and demo, lives on TheResonantIdentity.com.';
const POINTS = [
  'The full episode archive',
  'A companion article for each episode',
  '7-day identity challenges and interactive demos',
];

/**
 * Right-hand flyout for the Work menu's Podcast item. Same panel as the home
 * page's service drawer (chip, title, short intro, "What's included", a primary
 * "Open on ..." button and a secondary "Back"); the primary button opens
 * TheResonantIdentity.com in a new tab. The wording is filler the owner asked
 * for on Dec 14, 2026 and can be replaced.
 */
export function PodcastFlyout({ open, onClose }: PodcastFlyoutProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      <div className={styles.scrim} onClick={onClose} aria-hidden='true' />
      <div
        className={`tw-blur ${styles.drawer}`}
        role='dialog'
        aria-modal='true'
        aria-label={TITLE}
      >
        <div className={styles.top}>
          <TwChip variant='teal' size='sm'>
            Podcast
          </TwChip>
          <button
            ref={closeRef}
            type='button'
            className={styles.close}
            onClick={onClose}
            aria-label='Close'
          >
            <svg
              width='20'
              height='20'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
              aria-hidden='true'
            >
              <line x1='5' y1='5' x2='19' y2='19' />
              <line x1='19' y1='5' x2='5' y2='19' />
            </svg>
          </button>
        </div>

        <h3 className={styles.title}>{TITLE}</h3>
        <p className={styles.blurb}>{BLURB}</p>

        <div className={styles.pointsLabel}>What&apos;s included</div>
        <ul className={styles.points}>
          {POINTS.map((point) => (
            <li key={point} className={styles.point}>
              <span className={styles.bullet} aria-hidden='true'>
                &#9670;
              </span>
              {point}
            </li>
          ))}
        </ul>

        <TwButton
          href={ROUTES.triEpisodes}
          target='_blank'
          rel='noopener noreferrer'
          className={styles.cta}
        >
          Open on TheResonantIdentity.com &#8599;
        </TwButton>
        <button type='button' className={styles.back} onClick={onClose}>
          Back
        </button>
      </div>
    </>
  );
}

export default PodcastFlyout;
