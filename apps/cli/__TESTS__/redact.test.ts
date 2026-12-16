import { describe, expect, it } from 'vitest';
import { REDACTED, toRedactedJson } from '../src/redact';

describe('Raw data redaction', () => {
  it('redacts personal information, also in nested objects and lists', () => {
    const data = {
      hostname: 'my-server',
      fqdn: 'my-server.home.lan',
      serial: 'ABC123',
      disks: [{ device: '/dev/sda', serialNum: 'S4EVNF0M' }],
      interfaces: [
        { iface: 'eth0', mac: 'aa:bb:cc:dd:ee:ff', ip6: '2001:db8::1' },
      ],
    };

    expect(JSON.parse(toRedactedJson(data))).to.deep.equal({
      hostname: REDACTED,
      fqdn: REDACTED,
      serial: REDACTED,
      disks: [{ device: '/dev/sda', serialNum: REDACTED }],
      interfaces: [{ iface: 'eth0', mac: REDACTED, ip6: REDACTED }],
    });
  });

  it('keeps empty values, so it stays visible that they are missing', () => {
    const data = { hostname: '', serial: null, mac: undefined };

    expect(JSON.parse(toRedactedJson(data))).to.deep.equal({
      hostname: '',
      serial: null,
    });
  });

  it('keeps the data that is needed to match mounts', () => {
    const blocks = [
      { name: 'sda1', uuid: '1234-ABCD', label: 'data', mount: '/mnt/data' },
    ];

    expect(JSON.parse(toRedactedJson(blocks))).to.deep.equal(blocks);
  });

  it('is minified JSON on a single line', () => {
    expect(toRedactedJson({ a: [1, { b: 2 }] })).to.equal('{"a":[1,{"b":2}]}');
  });
});
