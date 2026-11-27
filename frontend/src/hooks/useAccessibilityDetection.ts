import { useState, useEffect } from 'react';

export interface AccessibilityProfile {
  prefersHighContrast: boolean;
  prefersReducedMotion: boolean;
  suggestedMode: 'blind' | 'deaf' | null;
  confidenceReason: string | null;
}

export function useAccessibilityDetection(): AccessibilityProfile {
  const [profile, setProfile] = useState<AccessibilityProfile>({
    prefersHighContrast: false,
    prefersReducedMotion: false,
    suggestedMode: null,
    confidenceReason: null,
  });

  useEffect(() => {
    const contrastQuery = window.matchMedia('(prefers-contrast: more)');
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    const updateProfile = () => {
      const highContrast = contrastQuery.matches;
      const reducedMotion = motionQuery.matches;

      let suggested: 'blind' | 'deaf' | null = null;
      let reason: string | null = null;

      if (highContrast) {
        suggested = 'blind';
        reason = 'High contrast OS preference detected';
      } else if (reducedMotion) {
        suggested = 'deaf';
        reason = 'Reduced motion environment detected';
      }

      setProfile({
        prefersHighContrast: highContrast,
        prefersReducedMotion: reducedMotion,
        suggestedMode: suggested,
        confidenceReason: reason,
      });
    };

    updateProfile();

    try {
      contrastQuery.addEventListener('change', updateProfile);
      motionQuery.addEventListener('change', updateProfile);
      return () => {
        contrastQuery.removeEventListener('change', updateProfile);
        motionQuery.removeEventListener('change', updateProfile);
      };
    } catch {
      // Fallback for older browsers
      contrastQuery.addListener(updateProfile);
      motionQuery.addListener(updateProfile);
      return () => {
        contrastQuery.removeListener(updateProfile);
        motionQuery.removeListener(updateProfile);
      };
    }
  }, []);

  return profile;
}
