
import React from 'react';

export const LoadingSpinner: React.FC = () => {
  return (
    <div className="flex justify-center items-center p-8">
      <div className="w-12 h-12 border-4 border-t-indigo-400 border-r-indigo-400 border-b-slate-600 border-l-slate-600 rounded-full animate-spin"></div>
    </div>
  );
};
