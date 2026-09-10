
import React from 'react';

export const LoadingSpinner: React.FC = () => {
  return (
    <div className="flex justify-center items-center p-8">
      <div className="relative w-14 h-14">
        <div className="absolute inset-0 rounded-full border-2 border-indigo-500/20"></div>
        <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-amber-400 border-r-indigo-400 animate-spin"></div>
        <div className="absolute inset-0 flex items-center justify-center text-amber-400/70 text-lg">✦</div>
      </div>
    </div>
  );
};
