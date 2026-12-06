import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { signJwt } from './auth.js';
import { createDeliveriesRouter, matchesTargetTown, parseNearTown } from './routes/deliveries.js';

describe('Geo address search town filtering', () => {
  it('matches only addresses in the selected town and state', () => {
    const target = parseNearTown('Billings, Montana');
    expect(target).toEqual({ rawTown: 'Billings', town: 'billings', state: 'montana' });

    expect(
      matchesTargetTown(
        {
          towns: ['Billings'],
          state: 'Montana',
          label: 'MetraPark Arena — 308 6th Avenue North, Billings, Montana 59101',
          lat: 45.802,
          lon: -108.481,
        },
        { ...target, nearLat: 45.7833, nearLon: -108.5007 }
      )
    ).toBe(true);

    // Rejects other towns / states
    expect(
      matchesTargetTown(
        {
          towns: ['Mandan'],
          state: 'North Dakota',
          label: '308 6th Avenue Northwest, Mandan, North Dakota 58554',
          lat: 46.8267,
          lon: -100.8896,
        },
        { ...target, nearLat: 45.7833, nearLon: -108.5007 }
      )
    ).toBe(false);

    expect(
      matchesTargetTown(
        {
          towns: ['Midvale'],
          state: 'Utah',
          label: 'The Church of Jesus Christ of Latter-day Saints — 308 6th Avenue, Midvale, Utah 84047',
          lat: 40.6111,
          lon: -111.8999,
        },
        { ...target, nearLat: 45.7833, nearLon: -108.5007 }
      )
    ).toBe(false);

    expect(
      matchesTargetTown(
        {
          towns: ['Laurel'],
          state: 'Montana',
          label: '308 6th Avenue, Laurel, Montana 59044',
          lat: 45.6691,
          lon: -108.7715,
        },
        { ...target, nearLat: 45.7833, nearLon: -108.5007 }
      )
    ).toBe(false);

    expect(
      matchesTargetTown(
        {
          towns: ['Billings'],
          state: 'Missouri',
          label: '308 6th Avenue, Billings, Missouri 65610',
          lat: 37.067,
          lon: -93.551,
        },
        { ...target, nearLat: 45.7833, nearLon: -108.5007 }
      )
    ).toBe(false);

    // Handles abbreviations like St. Louis, MO <-> Saint Louis, Missouri
    const stLouis = parseNearTown('St. Louis, MO');
    expect(
      matchesTargetTown(
        {
          towns: ['Saint Louis'],
          state: 'Missouri',
          label: '100 Market Street, Saint Louis, Missouri 63101',
          lat: 38.627,
          lon: -90.199,
        },
        stLouis
      )
    ).toBe(true);
  });

  it('bounds upstream requests and filters out out-of-town results in GET /api/v1/geo/search', async () => {
    const app = express();
    app.use('/api/v1', createDeliveriesRouter({} as any));
    const token = signJwt('test-user', 'test@example.com');

    const fetchedUrls: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input);
      fetchedUrls.push(url);

      if (url.includes('photon.komoot.io')) {
        return new Response(
          JSON.stringify({
            features: [
              {
                geometry: { coordinates: [-108.481, 45.802] },
                properties: {
                  name: 'MetraPark Arena',
                  housenumber: '308',
                  street: '6th Avenue North',
                  city: 'Billings',
                  state: 'Montana',
                  postcode: '59101',
                  osm_key: 'amenity',
                  osm_value: 'conference_centre',
                },
              },
              {
                geometry: { coordinates: [-100.8896, 46.8267] },
                properties: {
                  housenumber: '308',
                  street: '6th Avenue Northwest',
                  city: 'Mandan',
                  state: 'North Dakota',
                  postcode: '58554',
                },
              },
              {
                geometry: { coordinates: [-111.8999, 40.6111] },
                properties: {
                  name: 'The Church of Jesus Christ of Latter-day Saints',
                  housenumber: '308',
                  street: '6th Avenue',
                  city: 'Midvale',
                  state: 'Utah',
                  postcode: '84047',
                },
              },
              {
                geometry: { coordinates: [-122.2929, 47.1854] },
                properties: {
                  housenumber: '308',
                  street: '6th Avenue Northwest',
                  city: 'Puyallup',
                  state: 'Washington',
                  postcode: '98371',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify([
          {
            lat: '45.792',
            lon: '-108.498',
            name: 'Baskin-Robbins',
            type: 'ice_cream',
            class: 'amenity',
            address: {
              house_number: '308',
              road: '6th Avenue North',
              city: 'Billings',
              state: 'Montana',
              postcode: '59101',
            },
          },
          {
            lat: '45.6691',
            lon: '-108.7715',
            type: 'house',
            class: 'building',
            address: {
              house_number: '308',
              road: '6th Avenue',
              city: 'Laurel',
              state: 'Montana',
              postcode: '59044',
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    try {
      const res = await request(app)
        .get('/api/v1/geo/search')
        .query({
          q: '308 6th ave',
          kind: 'address',
          near: 'Billings, Montana',
          nearLat: '45.7833',
          nearLon: '-108.5007',
        })
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
      const labels = res.body.map((r: any) => r.label);
      expect(labels.every((l: string) => l.includes('Billings, Montana'))).toBe(true);
      expect(labels.some((l: string) => /Mandan|Midvale|Puyallup|Laurel/.test(l))).toBe(false);

      const nomReq = fetchedUrls.find((u) => u.includes('nominatim.openstreetmap.org')) || '';
      const photonReq = fetchedUrls.find((u) => u.includes('photon.komoot.io')) || '';
      expect(nomReq).toContain('bounded=1');
      expect(nomReq).toContain('viewbox=');
      expect(photonReq).toContain('bbox=');
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
