import { LinkVisualComponent } from './link-visual.component';

describe('LinkVisualComponent', () => {
  let component: LinkVisualComponent;

  beforeEach(() => {
    component = new LinkVisualComponent();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('togglePopover closes an open popover', () => {
    const popover = jasmine.createSpyObj('NgbPopover', ['isOpen', 'open', 'close']);
    popover.isOpen.and.returnValue(true);
    component.togglePopover(popover);
    expect(popover.close).toHaveBeenCalled();
    expect(popover.open).not.toHaveBeenCalled();
  });

  it('togglePopover opens a closed popover', () => {
    const popover = jasmine.createSpyObj('NgbPopover', ['isOpen', 'open', 'close']);
    popover.isOpen.and.returnValue(false);
    component.togglePopover(popover);
    expect(popover.open).toHaveBeenCalled();
    expect(popover.close).not.toHaveBeenCalled();
  });

  describe('stroke styling', () => {
    it('defaults to an opaque black line as wide as strokeWidth', () => {
      component.link = { strokeWidth: 5 } as any;
      expect(component.stroke).toBe('rgb(0, 0, 0)');
      expect(component.opacity).toBe(1);
      expect(component.width).toBe(5);
    });

    it('uses color, opacity and width overrides when set', () => {
      component.link = { strokeWidth: 5, color: '#94a3b8', opacity: 0.2, width: 1.5 } as any;
      expect(component.stroke).toBe('#94a3b8');
      expect(component.opacity).toBe(0.2);
      expect(component.width).toBe(1.5);
    });
  });
});
