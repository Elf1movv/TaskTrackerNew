import {cleanup,fireEvent,render,screen} from "@testing-library/react"
import {afterEach,expect,it,vi} from "vitest"
import BoardPreview from "./BoardPreview"

vi.mock("@/shared/ui/use-mobile",()=>({useIsMobile:()=>true}))
afterEach(()=>{cleanup();window.history.replaceState(null,"","/")})

it.each([320,360,390,430])("mirrors the first and last card at %i px",width=>{
 window.history.replaceState(null,"","/tasks?preview=30#goals-board")
 render(<BoardPreview exit={vi.fn()}/>)
 const rail=screen.getByRole("region",{name:"Доска целей"})
 expect(rail.closest("#board-preview .g3")).not.toBeNull()
 const cards=Array.from(rail.children)
 expect(cards).toHaveLength(3)
 const card=width*.9,gap=12,stride=card+gap
 cards.forEach((el,i)=>Object.defineProperty(el,"offsetLeft",{value:i*stride}))
 Object.defineProperties(rail,{clientWidth:{value:width},scrollWidth:{value:2*stride+card}})
 const next=screen.getByLabelText("Следующая цель")
 fireEvent.click(next)
 expect(rail.scrollLeft).toBe(stride)
 fireEvent.click(next)
 expect(2*stride+card-rail.scrollLeft).toBe(width)
 expect(2*stride-rail.scrollLeft-gap).toBe(width-stride)
 expect(next.hasAttribute("disabled")).toBe(true)
 rail.scrollLeft=0
 fireEvent.scroll(rail)
 expect(screen.getByText("Цель 1 из 3")).toBeTruthy()
})
