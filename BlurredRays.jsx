import { useRef, useMemo } from 'react';
import { Vector2, Vector3, Vector4, CustomBlending } from 'three';
import { useShaderEffect } from './useShaderEffect';

const vertexShader = `
void main() {
  gl_Position = vec4(position, 1.0);
}
`;

const fragmentShader = `
#define PI 3.14159265359

uniform float iTime;
uniform vec2 iResolution;
uniform vec4 iMouse;
uniform float uCompression;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
uniform float uStreakCount;
uniform float uStretchFactor;
uniform float uIntensity;
uniform float uSpeed;
uniform float uRotation;
uniform float uFadePower;
uniform float uOpacity;

float computeStreak(vec2 coord, float timeOffset) {
  coord.x = coord.x * uStreakCount;
  float horizontalPos = fract(coord.x);
  float columnIndex = floor(coord.x);

  coord.y *= uStretchFactor;

  float randomOffset = sin(columnIndex * 215.4);
  float speedVariation = cos(columnIndex * 33.1) * 0.3 + 0.7;
  float dynamicTrail = mix(95.0, 35.0, speedVariation);

  float animatedY = fract(coord.y + timeOffset * speedVariation + randomOffset);
  float streakValue = animatedY * dynamicTrail;

  streakValue = 1.0 / streakValue;
  streakValue = smoothstep(0.0, 1.0, streakValue * streakValue);
  streakValue = sin(streakValue * PI) * (speedVariation * 5.0);

  float horizontalFalloff = sin(horizontalPos * PI);

  return streakValue * (horizontalFalloff * horizontalFalloff);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * iResolution) / iResolution.y;

  float distFromCenter = length(uv) + 0.1;

  float angle = atan(uv.x, uv.y) / PI + uRotation;
  float radius = 2.5 / distFromCenter;
  vec2 polarCoord = vec2(angle, radius);

  float compressionFactor = mix(1.0, 0.5, uCompression);
  polarCoord.y *= compressionFactor;

  float animTime = iTime * 0.4 * uSpeed;

  vec3 finalColor = vec3(0.0);
  finalColor += uColor1 * computeStreak(polarCoord, animTime);
  finalColor += uColor2 * computeStreak(polarCoord, animTime + 0.33);
  finalColor += uColor3 * computeStreak(polarCoord, animTime + 0.66);

  finalColor *= uIntensity;
  float distanceFade = pow(distFromCenter, uFadePower);
  finalColor *= distanceFade;

  finalColor *= uOpacity;

  float alpha = max(max(finalColor.r, finalColor.g), finalColor.b);
  gl_FragColor = vec4(finalColor, alpha);
}
`;

function hexToVec3(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return m
    ? new Vector3(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255)
    : new Vector3(1, 0.4, 0.13);
}

export default function BlurredRays({
  speed = 0.5,
  primaryColor = '#5227FF',
  secondaryColor = '#FF9FFC',
  tertiaryColor = '#B19EEF',
  streakCount = 128,
  stretchFactor = 0.05,
  intensity = 1,
  rotation = 0,
  fadePower = 2,
  opacity = 1,
}) {
  const containerRef = useRef(null);

  const uniforms = useMemo(
    () => ({
      iTime: { value: 0 },
      iResolution: { value: new Vector2(1, 1) },
      iMouse: { value: new Vector4(0, 0, 0, 0) },
      uCompression: { value: 0 },
      uColor1: { value: hexToVec3(primaryColor) },
      uColor2: { value: hexToVec3(secondaryColor) },
      uColor3: { value: hexToVec3(tertiaryColor) },
      uStreakCount: { value: streakCount },
      uStretchFactor: { value: stretchFactor },
      uIntensity: { value: intensity },
      uSpeed: { value: speed },
      uRotation: { value: rotation },
      uFadePower: { value: fadePower },
      uOpacity: { value: opacity },
    }),
    []
  );

  useShaderEffect({
    containerRef,
    vertexShader,
    fragmentShader,
    uniforms,
    speed: 1,
  });

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />;
}
