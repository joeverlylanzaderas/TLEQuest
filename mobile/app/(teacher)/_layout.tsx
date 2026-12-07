// mobile/app/(teacher)/_layout.tsx
import React, { useState } from 'react';
import { Slot } from 'expo-router';
import { TeacherSidebarProvider } from '../../src/components/TeacherSidebar';
import { useAuth } from '../../src/context/AuthContext';
import ConfirmModal from '../../src/components/ConfirmModal';
import { useReviewBeforeSignOut } from '../../src/components/ReviewAppRow';

export default function TeacherLayout() {
  const { signOut } = useAuth();
  const { signOutAfterReviewPrompt, reviewPrompt } = useReviewBeforeSignOut('teacher');
  const [showSignOut, setShowSignOut] = useState(false);

  const handleLogout = () => {
    setShowSignOut(true);
  };

  return (
    <TeacherSidebarProvider
      logoSource={require('../../assets/images/tlequest-logo3.png')}
      onLogout={handleLogout}
    >
      <Slot />

      <ConfirmModal
        visible={showSignOut}
        title="Sign out?"
        message="You will need to log in again."
        onCancel={() => setShowSignOut(false)}
        onConfirm={async () => {
          setShowSignOut(false);
          if (signOutAfterReviewPrompt) {
            signOutAfterReviewPrompt();
          } else {
            await signOut();
          }
        }}
      />
      {reviewPrompt}
    </TeacherSidebarProvider>
  );
}