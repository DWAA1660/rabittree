import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RabbitPhoto } from '@rabbittree/shared';
import { adjustComparisonZoom, resolvePhotoPair, selectComparisonPhoto } from '../lib/photoComparison';
import { RabbitPhotoComparison } from './RabbitPhotoComparison';

function fixture(id: string, takenDate: string, ageLabel: string): RabbitPhoto {
  return {
    id, takenDate, ageLabel, rabbitId: 'fixture-rabbit', userId: 'fixture-owner', createdAt: takenDate,
    photoUrl: `/fixtures/${id}.svg`, tag: 'growth', caption: '', isProfilePhoto: false,
  };
}

const oldest = fixture('oldest', '2026-01-03', '3 weeks');
const newest = fixture('newest', '2026-09-05', '8 months');
const mid = fixture('middle', '2026-04-20', '');

describe('photo timeline comparison', () => {
  it('starts with oldest and newest photos, and preserves or repairs selection as the timeline changes', () => {
    expect(resolvePhotoPair([mid, newest, oldest])).toEqual([oldest, newest]);
    expect(resolvePhotoPair([mid, newest, oldest], ['newest', 'middle'])).toEqual([newest, mid]);
    expect(resolvePhotoPair([mid, newest], ['newest', 'deleted'])).toEqual([newest, mid]);
    expect(resolvePhotoPair([mid, mid])).toBeNull();
    expect(resolvePhotoPair([mid])).toBeNull();
  });

  it('can swap by selecting the other photo and clamps shared zoom to its supported bounds', () => {
    expect(selectComparisonPhoto(['oldest', 'newest'], 0, 'newest')).toEqual(['newest', 'oldest']);
    expect(selectComparisonPhoto(['oldest', 'newest'], 1, 'middle')).toEqual(['oldest', 'middle']);
    expect(adjustComparisonZoom(100, -1)).toBe(100);
    expect(adjustComparisonZoom(100, 1)).toBe(125);
    expect(adjustComparisonZoom(250, 1)).toBe(250);
  });

  it('renders the phone stack, both fixture images, their dates and ages, and labeled controls', () => {
    const markup = renderToStaticMarkup(<RabbitPhotoComparison id="fixture-panel" rabbitName="Oak" photos={[newest, oldest]}
      photoSource={(photo) => photo.photoUrl} photoAge={(photo) => photo.ageLabel}
      photoTag={() => 'Growth'} onClose={() => {}} />);
    expect(markup).toContain('grid-cols-1');
    expect(markup).toContain('sm:grid-cols-2');
    expect(markup).toContain('Swap photos');
    expect(markup).toContain('Zoom in both photos');
    expect(markup.match(/style="transform:scale\(1\)"/g)).toHaveLength(2);
    expect(markup).toContain('<time dateTime="2026-01-03">2026-01-03</time>');
    expect(markup).toContain('<time dateTime="2026-09-05">2026-09-05</time>');
    expect(markup).toContain('3 weeks');
    expect(markup).toContain('8 months');
    expect(markup).toContain('/fixtures/oldest.svg');
    expect(markup).toContain('/fixtures/newest.svg');
  });
});
