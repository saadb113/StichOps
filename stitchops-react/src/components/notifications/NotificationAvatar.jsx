import Avatar from '../common/Avatar';

// The employee behind a notification (e.g. the salesperson who added a
// customer) or a neutral placeholder for system-wide notifications.
export default function NotificationAvatar({ employee }) {
  if (!employee) {
    return <span className="elg-notif-avatar elg-notif-avatar-fallback" />;
  }
  const initials = employee.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <Avatar
      className="elg-notif-avatar elg-notif-avatar-initials"
      src={employee.photo}
      fallback={initials}
    />
  );
}
