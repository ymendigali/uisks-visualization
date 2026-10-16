import type { ReactNode } from 'react';
import { useAccess } from '../../context/AccessContext';
import PageLoader from '../PageLoader/PageLoader';
import LockedSection from './LockedSection';

interface RequireAccessProps {
  title: string;
  children: ReactNode;
}

// Sections closed in preview mode (spec §4): anonymous visitors see the title and a sign-in prompt.
const RequireAccess = ({ title, children }: RequireAccessProps) => {
  const { level, isLoading } = useAccess();
  if (isLoading) {
    return <PageLoader />;
  }
  if (level === 'PREVIEW') {
    return <LockedSection title={title} />;
  }
  return <>{children}</>;
};

export default RequireAccess;
