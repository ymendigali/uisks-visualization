import type { ReactNode } from 'react';
import { useAccess } from '../../context/AccessContext';
import PageLoader from '../PageLoader/PageLoader';
import LockedSection from './LockedSection';

interface RequireAccessProps {
  title: string;
  children: ReactNode;
}

// Sections that need the view_full right show a sign-in prompt to visitors without it
// (currently viewing is open to everyone, so this only matters if the matrix changes).
const RequireAccess = ({ title, children }: RequireAccessProps) => {
  const { can, isLoading } = useAccess();
  if (isLoading) {
    return <PageLoader />;
  }
  if (!can('view_full')) {
    return <LockedSection title={title} />;
  }
  return <>{children}</>;
};

export default RequireAccess;
