
import React from 'react';

export const AstrologyIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
    <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6" />
    <path d="M12 3v6" />
    <path d="M12 15v7" />
    <path d="m4.5 8.5 15 7" />
    <path d="m4.5 15.5 15-7" />
  </svg>
);
