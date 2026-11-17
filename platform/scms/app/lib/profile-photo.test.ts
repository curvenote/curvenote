/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { imageTypeOf, isProfilePath, profilePhotoPath, userProfilePrefix } from './profile-photo';

const MD5 = 'd41d8cd98f00b204e9800998ecf8427e';

describe('profile photo paths', () => {
  it('keeps each user’s profile files under users/<id>/profile/', () => {
    expect(userProfilePrefix('u1')).toBe('users/u1/profile/');
    expect(profilePhotoPath('u1', MD5, 'image/webp')).toBe(`users/u1/profile/${MD5}/photo.webp`);
    expect(profilePhotoPath('u1', MD5, 'image/jpeg')).toBe(`users/u1/profile/${MD5}/photo.jpg`);
  });

  it('takes only the image types the editor saves', () => {
    expect(profilePhotoPath('u1', MD5, 'image/gif')).toBeUndefined();
    expect(profilePhotoPath('u1', MD5, 'text/html')).toBeUndefined();
  });

  it('knows a user’s own profile path from anyone else’s', () => {
    const path = profilePhotoPath('u1', MD5, 'image/webp')!;
    expect(isProfilePath(path, 'u1')).toBe(true);
    expect(isProfilePath(path, 'u2')).toBe(false);
    expect(isProfilePath('users/u1/profile/', 'u1')).toBe(false);
    expect(isProfilePath('users/u1/profile/../../u2/profile/x/photo.webp', 'u1')).toBe(false);
    expect(isProfilePath(`sub/abc/${MD5}/thumbnail.png`, 'u1')).toBe(false);
  });
});

describe('imageTypeOf', () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);

  it('knows WebP, PNG and JPEG from their first bytes', () => {
    const webp = bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50);
    expect(imageTypeOf(webp)).toBe('image/webp');
    expect(imageTypeOf(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
    expect(imageTypeOf(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
  });

  it('refuses anything else, whatever it was declared as', () => {
    expect(
      imageTypeOf(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')),
    ).toBeUndefined();
    expect(imageTypeOf(bytes(0x47, 0x49, 0x46, 0x38))).toBeUndefined(); // GIF
    expect(imageTypeOf(new Uint8Array())).toBeUndefined();
  });
});
